#!/usr/bin/env python3
"""
FastAPI Server for Video Person Extraction & VLM Body Language Analysis.
Provides endpoints for video processing and proxy VLM completions.
"""

import io
import os
import cv2
import math
import base64
import asyncio
import tempfile
import requests
import json
from pathlib import Path
from typing import List, Dict, Any, Optional
from fastapi import FastAPI, UploadFile, File, HTTPException, Form
from fastapi.staticfiles import StaticFiles
from fastapi.responses import HTMLResponse, JSONResponse, StreamingResponse
from pydantic import BaseModel
from PIL import Image
from ultralytics import YOLO

app = FastAPI(
    title="Interview Body Language Analyzer API",
    description="Processes interview videos using YOLO26 to crop the interviewee and formats payloads for VLM analysis.",
    version="1.0.0"
)

# Configuration: Path to the trained YOLO weights
YOLO_MODEL_PATH = "yolo26n.pt"
model = None

def load_yolo_model():
    global model
    if model is None:
        print(f"Loading YOLO26 model: {YOLO_MODEL_PATH}")
        model = YOLO(YOLO_MODEL_PATH)
    return model

def resize_image_min_dim(pil_image: Image.Image, target_min_dim: int = 360) -> Image.Image:
    """Resize the image so the smaller dimension is exactly target_min_dim,
    keeping the aspect ratio intact.
    """
    w, h = pil_image.size
    if w <= 0 or h <= 0:
        raise ValueError(f"Invalid image dimensions: {w}x{h}")

    if w < h:
        new_w = target_min_dim
        new_h = int(h * (target_min_dim / w))
    else:
        new_h = target_min_dim
        new_w = int(w * (target_min_dim / h))

    return pil_image.resize((new_w, new_h), Image.Resampling.LANCZOS)

class VLMProxyRequest(BaseModel):
    endpoint_url: str
    api_key: str = ""
    payload: Dict[str, Any]

class FrameResultSaveRequest(BaseModel):
    second: int
    result: Dict[str, Any]

@app.post("/save-frame-result")
async def save_frame_result_endpoint(req: FrameResultSaveRequest):
    """Saves individual frame analysis results to a JSON file in the 'vlm_outputs' directory."""
    try:
        out_dir = Path("vlm_outputs")
        out_dir.mkdir(parents=True, exist_ok=True)
        out_path = out_dir / f"crop_sec_{req.second:04d}.json"
        import json
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(req.result, f, indent=2)
        return {"status": "success", "path": str(out_path.resolve())}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error saving frame result: {str(e)}")

@app.post("/process-video")
async def process_video_endpoint(
    file: UploadFile = File(..., description="Uploaded MP4 or other video file"),
    conf: float = Form(0.25),
    frame_step: int = Form(1)
):
    """Processes uploaded video to extract 1 frame per frame_step seconds, run YOLO26,
    crop the detected person, and return base64 crops.
    """
    yolo = load_yolo_model()
    
    suffix = Path(file.filename).suffix.lower()
    if suffix not in {".mp4", ".avi", ".mov", ".mkv", ".webm"}:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported video format '{suffix}'. Supported formats are: MP4, AVI, MOV, MKV, WEBM."
        )

    # Save uploaded file temporarily to process with OpenCV
    temp_dir = tempfile.gettempdir()
    temp_video_path = os.path.join(temp_dir, f"upload_{os.getpid()}_{file.filename}")
    
    try:
        with open(temp_video_path, "wb") as f:
            f.write(await file.read())
            
        cap = cv2.VideoCapture(temp_video_path)
        if not cap.isOpened():
            raise HTTPException(status_code=400, detail="Could not open uploaded video file.")
            
        fps = cap.get(cv2.CAP_PROP_FPS)
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        duration = total_frames / fps if fps > 0 else 0
        
        print(f"Server: Processing video '{file.filename}' | FPS: {fps:.2f} | Frames: {total_frames} | Duration: {duration:.2f}s")
        
        crops = []
        sec = 0
        
        def run_inference_on_frame(frame):
            return yolo(frame, verbose=False)

        while True:
            frame_idx = int(round(sec * fps))
            if frame_idx >= total_frames:
                break
                
            cap.set(cv2.CAP_PROP_POS_FRAMES, frame_idx)
            ret, frame = cap.read()
            if not ret:
                break
                
            frame_rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            pil_img = Image.fromarray(frame_rgb)
            
            # Run YOLO in thread since it's CPU/GPU-bound
            results = yolo(frame, verbose=False)
            
            # Find persons
            person_detections = []
            for r in results:
                boxes = r.boxes
                for idx, box in enumerate(boxes):
                    cls_idx = int(box.cls)
                    box_conf = float(box.conf)
                    
                    if cls_idx == 0 and box_conf >= conf:
                        coords = box.xyxy[0].tolist()
                        x1, y1, x2, y2 = coords
                        width = x2 - x1
                        height = y2 - y1
                        person_detections.append({
                            'box': (x1, y1, x2, y2),
                            'size': width * height,
                            'conf': box_conf
                        })
            
            # Bounding box coordinates
            target_box = None
            detected_conf = 0.0
            
            if person_detections:
                person_detections.sort(key=lambda x: x['size'], reverse=True)
                best_det = person_detections[0]
                target_box = best_det['box']
                detected_conf = best_det['conf']
                
            if target_box:
                x1, y1, x2, y2 = [int(coord) for coord in target_box]
                crop_pil = pil_img.crop((x1, y1, x2, y2))
                resized_crop = resize_image_min_dim(crop_pil, target_min_dim=360)
            else:
                # Fallback to full frame resized
                resized_crop = resize_image_min_dim(pil_img, target_min_dim=360)
                
            # Base64 Encode PNG
            buf = io.BytesIO()
            resized_crop.save(buf, format="PNG")
            b64_str = base64.b64encode(buf.getvalue()).decode("utf-8")
            
            crops.append({
                "second": sec,
                "frame_index": frame_idx,
                "detected": target_box is not None,
                "confidence": detected_conf,
                "base64_image": b64_str,
                "image_size": resized_crop.size
            })
            
            sec += frame_step
            
        cap.release()
        
        return {
            "filename": file.filename,
            "fps": fps,
            "duration_seconds": duration,
            "total_frames": total_frames,
            "crops_count": len(crops),
            "crops": crops
        }
        
    except Exception as e:
        print(f"Error processing video: {e}")
        raise HTTPException(status_code=500, detail=f"Error processing video: {str(e)}")
    finally:
        if os.path.exists(temp_video_path):
            try:
                os.remove(temp_video_path)
            except OSError:
                pass

@app.post("/proxy-vlm")
async def proxy_vlm_endpoint(req: VLMProxyRequest):
    """Proxies VLM completions requests from client to VLM server, avoiding CORS errors with retries."""
    headers = {
        "Content-Type": "application/json"
    }
    if req.api_key:
        headers["Authorization"] = f"Bearer {req.api_key}"
        
    max_retries = 4
    for attempt in range(1, max_retries + 1):
        try:
            # Run request in thread executor (180s timeout for thinking models)
            response = await asyncio.to_thread(
                requests.post,
                req.endpoint_url,
                json=req.payload,
                headers=headers,
                timeout=180
            )
            
            # If rate limited or transient server error, sleep and retry
            if response.status_code in {429, 502, 503, 504} and attempt < max_retries:
                wait_time = attempt * 5
                print(f"  Proxy: Status {response.status_code}, retrying in {wait_time}s (attempt {attempt}/{max_retries})")
                await asyncio.sleep(wait_time)
                continue
                
            if response.status_code != 200:
                print(f"  Proxy: VLM server returned non-200 status {response.status_code}. Response content: {response.text[:1000]}")
                
            try:
                res_json = response.json()
                return {
                    "status_code": response.status_code,
                    "response": res_json
                }
            except ValueError:
                return {
                    "status_code": response.status_code,
                    "response": response.text
                }
        except Exception as e:
            print(f"  Proxy: Connection error on attempt {attempt}/{max_retries}: {e}")
            if attempt == max_retries:
                raise HTTPException(status_code=500, detail=f"Error contacting VLM after {max_retries} attempts: {str(e)}")
            wait_time = attempt * 5
            await asyncio.sleep(wait_time)

@app.post("/proxy-vlm-stream")
async def proxy_vlm_stream_endpoint(req: VLMProxyRequest):
    """Proxies VLM completions requests from client to VLM server with streaming support."""
    headers = {
        "Content-Type": "application/json"
    }
    if req.api_key:
        headers["Authorization"] = f"Bearer {req.api_key}"
        
    req.payload["stream"] = True
    
    def generate():
        try:
            with requests.post(
                req.endpoint_url,
                json=req.payload,
                headers=headers,
                stream=True,
                timeout=180
            ) as response:
                if response.status_code != 200:
                    print(f"  Proxy stream: VLM returned non-200 status {response.status_code}. Content: {response.text[:1000]}")
                    yield f"data: {json.dumps({'error': f'VLM returned status {response.status_code}', 'detail': response.text[:1000]})}\n\n"
                    return
                    
                for line in response.iter_lines():
                    if line:
                        yield line.decode("utf-8") + "\n"
        except Exception as e:
            print(f"  Proxy stream error: {e}")
            yield f"data: {json.dumps({'error': str(e)})}\n\n"
            
    return StreamingResponse(generate(), media_type="text/event-stream")

# Mount static files (will create static folder in workspace)
static_path = Path(__file__).parent / "static"
static_path.mkdir(parents=True, exist_ok=True)
app.mount("/static", StaticFiles(directory=static_path), name="static")

@app.get("/", response_class=HTMLResponse)
async def serve_index():
    index_file = static_path / "index.html"
    if index_file.exists():
        return HTMLResponse(content=index_file.read_text(encoding="utf-8"))
    return HTMLResponse(content="<h1>Interview Body Language Analyzer</h1><p>Frontend static assets not loaded yet.</p>")

