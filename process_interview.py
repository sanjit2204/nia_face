#!/usr/bin/env python3
"""
Video Frame Extraction, YOLO Person Detection, and Resizing Pipeline.
Extracts 1 frame per second, detects the primary person (largest bbox),
crops the box, and resizes so the smallest dimension is exactly 360px.
"""

import os
import cv2
import math
import argparse
from pathlib import Path
from PIL import Image
from ultralytics import YOLO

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

def process_video(video_path: str, model_path: str, output_dir: str, conf_threshold: float, crop_padding: float, frame_step: int = 1):
    # Load YOLO model
    print(f"Loading YOLO model: {model_path}")
    model = YOLO(model_path)
    
    # Check output directory
    out_path = Path(output_dir)
    out_path.mkdir(parents=True, exist_ok=True)
    
    # Open Video
    print(f"Opening video: {video_path}")
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        print(f"Error: Could not open video {video_path}")
        return
        
    fps = cap.get(cv2.CAP_PROP_FPS)
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    duration = total_frames / fps if fps > 0 else 0
    print(f"Video Info: {fps:.2f} FPS, {total_frames} total frames, duration: {duration:.2f}s")
    
    sec = 0
    while True:
        frame_idx = int(round(sec * fps))
        if frame_idx >= total_frames:
            break
            
        cap.set(cv2.CAP_PROP_POS_FRAMES, frame_idx)
        ret, frame = cap.read()
        if not ret:
            # If set fails or we read past the end, break
            break
            
        # Convert BGR (OpenCV) to RGB (PIL)
        frame_rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        pil_img = Image.fromarray(frame_rgb)
        
        # Run YOLO detection
        results = model(frame, verbose=False)
        
        # In COCO: class 0 is 'person'
        person_detections = []
        for r in results:
            boxes = r.boxes
            for idx, box in enumerate(boxes):
                cls_idx = int(box.cls)
                conf = float(box.conf)
                
                # Check if it is a person and confidence is above threshold
                if cls_idx == 0 and conf >= conf_threshold:
                    coords = box.xyxy[0].tolist()
                    x1, y1, x2, y2 = coords
                    width = x2 - x1
                    height = y2 - y1
                    person_detections.append({
                        'box': (x1, y1, x2, y2),
                        'size': width * height,
                        'conf': conf
                    })
                    
        if not person_detections:
            print(f"Second {sec:04d} (Frame {frame_idx}): No person detected. Saving full frame resized as fallback.")
            resized_full = resize_image_min_dim(pil_img, target_min_dim=360)
            out_filename = out_path / f"crop_sec_{sec:04d}.png"
            resized_full.save(out_filename)
            sec += 1
            continue
            
        # Sort by size descending, select the largest one (likely the main interviewee)
        person_detections.sort(key=lambda x: x['size'], reverse=True)
        best_detection = person_detections[0]
        x1, y1, x2, y2 = best_detection['box']
        
        # Add padding if requested
        if crop_padding > 0:
            bw = x2 - x1
            bh = y2 - y1
            pad_x = bw * crop_padding
            pad_y = bh * crop_padding
            
            x1 = max(0, x1 - pad_x)
            y1 = max(0, y1 - pad_y)
            x2 = min(frame.shape[1], x2 + pad_x)
            y2 = min(frame.shape[0], y2 + pad_y)
            
        x1, y1, x2, y2 = int(x1), int(y1), int(x2), int(y2)
        
        # Crop the person
        crop_pil = pil_img.crop((x1, y1, x2, y2))
        
        # Resize crop (smallest dimension is 360px)
        resized_crop = resize_image_min_dim(crop_pil, target_min_dim=360)
        
        # Save output
        out_filename = out_path / f"crop_sec_{sec:04d}.png"
        resized_crop.save(out_filename)
        print(f"Second {sec:04d} (Frame {frame_idx}): Detected person (conf: {best_detection['conf']:.2f}). Saved crop to {out_filename.name} (size: {resized_crop.size})")
        
        sec += frame_step
        
    cap.release()
    print("Video processing finished.")

def main():
    parser = argparse.ArgumentParser(description="Extract video frames at configurable steps, run YOLO person detection, crop and scale.")
    parser.add_argument("--video", required=True, help="Path to input video file")
    parser.add_argument("--model", default="yolo26n.pt", help="Path to YOLO weights (default: yolo26n.pt)")
    parser.add_argument("--output-dir", default="person_crops", help="Output directory to save cropped frames")
    parser.add_argument("--conf", type=float, default=0.25, help="YOLO confidence threshold for person detection")
    parser.add_argument("--padding", type=float, default=0.0, help="Percentage padding around bounding box (e.g., 0.05 for 5%, default: 0.0)")
    parser.add_argument("--step", type=int, default=1, help="Seconds between extracted frames (default: 1)")
    
    args = parser.parse_args()
    
    process_video(
        video_path=args.video,
        model_path=args.model,
        output_dir=args.output_dir,
        conf_threshold=args.conf,
        crop_padding=args.padding,
        frame_step=args.step
    )

if __name__ == "__main__":
    main()
