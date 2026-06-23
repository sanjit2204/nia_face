# Interview Body Language Analyzer AI 🎥🧠

An advanced system for non-verbal communication and behavioral presence analysis in interview videos. This project combines **YOLO-nano-26-based person detection & cropping** with **Vision-Language Model (VLM) frame-by-frame reasoning** to provide comprehensive behavioral reports.

It features both an interactive, dark-mode **web dashboard** (built with FastAPI and Vanilla CSS/JS) and a **Command Line Interface (CLI)** for batch offline processing.

---

## 🚀 Key Features

*   **YOLO-Powered Subject Cropping:** Automatically detects the primary interviewee (largest bounding box), crops the area, and resizes it to a standardized resolution (minimum dimension 360px) to keep payloads lightweight.
*   **8 Core Behavioral Metrics:**
    *   **Posture:** Evaluates back alignment and sitting position.
    *   **Gestures:** Evaluates illustrative hand movements vs. fidgeting or stiffness.
    *   **Expression:** Evaluates facial tension and professional composure.
    *   **Eye Contact:** Evaluates gaze stability toward the camera vs. looking away.
    *   **Self-Touch Frequency:** Critically assesses face, hair, neck, nose, mouth, or shoulder touching (which signifies anxiety). A higher score represents less self-touching behavior.
    *   **Forward Engagement:** Assesses body lean relative to the camera (leaning slightly forward indicates engagement; leaning back too far indicates detachment).
    *   **Smile Appropriateness:** Assesses if smiles are warm/natural and appropriate for positive contexts, rather than missing or forced/tense.
    *   **Overall State:** An overall synthesis (e.g. confident, nervous, engaged).
*   **Dual-Role Evaluation Instructions:**
    *   *Candidate Speaking:* Focuses on speaking delivery, hand gestures, postural stability, and vocal-visual alignment.
    *   *Interviewer Speaking:* Focuses on candidate's listening behavior (active listening, nodding, camera focus, receptive posture).
*   **Transcript-to-Time Alignment:** Syncs relative frame timestamps to spoken speaker turns, tailoring VLM prompts dynamically.
*   **CORS & Rate Limit Proxy:** Built-in FastAPI proxy endpoints with automated rate-limit backoff (HTTP 429 recovery) and stream proxying.
*   **Visual Corrective Comparison:** Connects metrics directly to correct visual references. Under each identified weakness, the dashboard and reports render illustrative reference images showing the correct behavior.
*   **Interactive Web Dashboard:** Dark-theme SPA with live video seek controls (click chart points or card logs to jump video time), timeline views, filters, and reports exporter.

---

## 📁 Project Directory Structure

```
nia_face/
├── README.md                  # This documentation file
├── server.py                  # FastAPI Backend & Proxy Server
├── process_interview.py       # Offline YOLO video extraction script
├── vlm_inference.py           # Offline batch VLM inference CLI script
├── yolo26n.pt                 # YOLO model weights (downloaded automatically if missing)
└── static/                    # Frontend Web Assets
    ├── index.html             # Dashboard UI structure & templates
    ├── app.js                 # Dashboard state manager & video syncer
    ├── style.css              # Custom premium glassmorphic stylesheet
    └── reference/             # Visual Behavior Reference images
        ├── correct_posture.png
        ├── correct_gestures.png
        ├── correct_expression.png
        ├── correct_eye_contact.png
        ├── correct_self_touch.png
        ├── correct_forward_engagement.png
        └── correct_smile_appropriateness.png
```

---

## 🛠️ System Architecture

1.  **FastAPI Backend (`server.py`):** Acts as the API hosting server and static assets router. Manages video uploads, coordinates OpenCV/YOLO bounding-box crops, saves frame analysis configurations, and proxies VLM requests.
2.  **Web Dashboard (`static/`):** A frontend single-page application orchestrating state management, video time seeking, raw JSON inspector overlays, and interactive timeline rendering.
3.  **CLI Processing Pipeline:**
    *   `process_interview.py`: Performs offline frame extraction and face/body cropping.
    *   `vlm_inference.py`: Performs offline VLM scoring on crops and compiles executive reports.

---

## 📦 Installation & Setup

### 1. Prerequisites
- Python 3.8+
- Active VLM API Key (Gemini API or OpenAI API)

### 2. Install Required Python Packages
```bash
pip install fastapi uvicorn ultralytics opencv-python pillow requests pydantic
```

### 3. Set Environment Variables
The analysis pipeline connects to Vision-Language models. Setup your API Key in your terminal:
- **Windows (PowerShell):**
  ```powershell
  $env:GEMINI_API_KEY="your-api-key-here"
  ```
- **Linux/macOS:**
  ```bash
  export GEMINI_API_KEY="your-api-key-here"
  ```

---

## 💻 How to Use

### Method A: Web Dashboard (Interactive)

1.  **Start the Server:**
    ```bash
    uvicorn server:app --reload --port 8000
    ```
2.  **Access the Dashboard:**
    Open your browser and navigate to `http://127.0.0.1:8000`.
3.  **Perform Analysis:**
    - Adjust YOLO Confidence or sampling frequency (e.g. 1 FPS) in the sidebar.
    - Set VLM provider/model details (Gemini OpenAI endpoint is configured by default).
    - Paste the interview transcript and set the video start clock time (to align frames).
    - Upload your video (MP4, AVI, MOV, MKV, or WEBM).
    - Watch the second-by-second crops appear and update live with VLM evaluations.
    - Review the generated **Executive Summary Report** showing strengths, weaknesses, and corrective reference images.
    - Click any point on the trend chart or timeline cards to seek the video player to that exact second.
    - Download findings as **JSON** or **Markdown**.

---

### Method B: Command Line Interface (CLI Batch)

For offline or batch processing, run the scripts in sequence:

#### Step 1: Crop Bounding Box Frames
Extracts and crops the candidate from the video to a folder:
```bash
python process_interview.py --video "interview.mp4" --output-dir "person_crops" --conf 0.25 --step 1
```

#### Step 2: Run VLM Inference
Queries the VLM for each crop, calculates average scores, and compiles reports:
```bash
python vlm_inference.py --crops-dir "person_crops" --transcript "transcript.txt" --output "vlm_analysis_results.json"
```

---

## 🔍 Core Logic & Custom Prompts

### 1. Mathematical Overall Score Calculation
For each frame, the VLM scores 8 individual metrics on a scale of 0-100. The frame's combined `score` is calculated as their mathematical average:
$$\text{Frame Score} = \frac{\sum(\text{Posture, Gestures, Expression, Eye Contact, Self-Touch, Forward Engagement, Smile Appr, Overall State})}{8}$$

### 2. Critical Scoring Directives
The VLM prompts are configured with strict instructions to score behavior critically:
*   **Gestures:** Score low (below 70) if no gestures are visible or if candidate remains stiff.
*   **Eye Contact:** Score low (below 70) if eye contact is not maintained correctly with the camera (e.g. looking away/down or staring unnaturally/rigidly).
*   **Expression/Smile:** Score low (below 70) if the smile is missing, forced, or inappropriate for an interview. Score low if facial expressions are flat or unprofessional.
*   **Self-Touch:** Score low (below 60) if candidate touches their face, hair, neck, nose, shoulders, or mouth.

### 3. Strength & Weakness Classification (85 Threshold)
Upon processing all frames, the average score for each metric is calculated across the entire timeline:
*   **Key Strength:** If the average score of a metric is **85 or above** ($\ge 85$), it is classified as a Strength.
*   **Area to Improve (Weakness):** If the average score is **less than 85** ($< 85$), it is classified as a Weakness. Under a weakness bullet, the report embeds the corresponding `/static/reference/correct_*.png` reference showing the correct candidate positioning.
