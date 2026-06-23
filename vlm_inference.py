#!/usr/bin/env python3
"""
VLM Body Language Inference Script.
Processes cropped images frame-by-frame, sends them to a VLM completions endpoint,
and saves second-by-second structured body language analysis.
"""

import os
import io
import re
import json
import time
import base64
import argparse
from pathlib import Path
import requests

def image_to_base64(image_path: Path) -> str:
    """Read image file and convert to base64 string."""
    with open(image_path, "rb") as f:
        img_bytes = f.read()
    return base64.b64encode(img_bytes).decode("utf-8")

def clean_json_response(text: str) -> dict:
    """Extract block between first { and last } from VLM response and parse as JSON.
    Includes best-effort recovery for truncated outputs.
    """
    import re
    # Strip out <think> tags (closed or unclosed) from reasoning models
    clean_text = re.sub(r'<think>[\s\S]*?(?:</think>|$)', '', text).strip()
    
    start_idx = clean_text.find('{')
    end_idx = clean_text.rfind('}')
    if start_idx != -1 and end_idx != -1 and end_idx > start_idx:
        clean_text = clean_text[start_idx:end_idx + 1]
    elif start_idx != -1 and (end_idx == -1 or end_idx <= start_idx):
        # Truncated output: found { but no matching closing }
        print(f"  Warning: JSON appears truncated (no closing }}). Attempting auto-recovery...")
        truncated = clean_text[start_idx:]
        # Try appending various closers to auto-close the JSON
        for closer in ['"}', '}', '"}]}']:
            try:
                result = json.loads(truncated + closer)
                print(f"  Auto-recovery succeeded.")
                return result
            except json.JSONDecodeError:
                continue
    
    try:
        return json.loads(clean_text)
    except json.JSONDecodeError as e:
        print(f"Warning: Failed to parse VLM response as JSON (output may be truncated by max_tokens): {e}")
        print(f"Raw Response: {text[:500]}")
        return {
            "error": f"Failed to parse JSON (output may be truncated by max_tokens): {e}",
            "raw_response": text
        }

def normalize_analysis_result(data: dict) -> dict:
    """Normalize the analysis result to ensure all keys are present in the exact order."""
    normalized = {}
    
    # Preserve error fields if present
    if "error" in data:
        normalized["error"] = data["error"]
        if "raw_response" in data:
            normalized["raw_response"] = data["raw_response"]
            
    # Preserve skipped fields if present
    if "skipped" in data:
        normalized["skipped"] = data["skipped"]
            
    # Descriptions
    desc_keys = ["posture", "gestures", "expression", "eye_contact", "self_touch", "forward_engagement", "smile_appropriateness", "overall_state"]
    for k in desc_keys:
        val = data.get(k, "")
        normalized[k] = str(val).strip() if val is not None else ""

    # Individual scores
    score_keys = ["posture_score", "gestures_score", "expression_score", "eye_contact_score", "self_touch_score", "forward_engagement_score", "smile_appropriateness_score", "overall_state_score"]
    for k in score_keys:
        if normalized.get("skipped"):
            normalized[k] = None
        else:
            val = data.get(k)
            try:
                if val is not None:
                    normalized[k] = int(float(val))
                else:
                    normalized[k] = 50
            except (ValueError, TypeError):
                normalized[k] = 50

    # Overall score calculation
    if normalized.get("skipped") or "error" in normalized:
        normalized["score"] = None
    else:
        scores_sum = 0
        for k in score_keys:
            scores_sum += normalized[k]
        normalized["score"] = int(round(scores_sum / 8.0))

    # Suggestion (populated later or preserved)
    normalized["suggestion"] = data.get("suggestion", "")
    return normalized

def compute_consecutive_suggestions(analysis_results: dict, second: int) -> str:
    """Check if any attribute score is below 70 for 3+ consecutive seconds and return standard suggestion(s)."""
    current_data = analysis_results.get(second)
    if not current_data or current_data.get("skipped") or "error" in current_data:
        return ""

    # Get sorted seconds
    seconds = sorted(analysis_results.keys())
    try:
        idx = seconds.index(second)
    except ValueError:
        return ""

    standard_suggestions = {
        "posture": "Sit straight and pull your shoulders back to project confidence. Slouching can indicate low energy or lack of engagement.",
        "gestures": "Keep your hands resting flat or relaxed on the desk when not speaking to avoid fidgeting. Restless movements indicate nervousness.",
        "expression": "Maintain a warm, pleasant facial expression and smile naturally. A flat or tense expression makes you appear unapproachable.",
        "eye_contact": "Focus your eyes steadily on the camera. Looking down or away frequently breaks engagement and indicates hesitation.",
        "self_touch": "Keep your hands resting flat or relaxed. Avoid touching your face, hair, or neck, as it shows nervousness.",
        "forward_engagement": "Lean slightly forward to show interest and engagement. Leaning back too far can make you appear detached or uninterested.",
        "smile_appropriateness": "Smile naturally at appropriate times (like greetings or positive moments) to build rapport. Avoid constant or forced smiling."
    }

    categories = [
        {"key": "posture_score", "text": standard_suggestions["posture"]},
        {"key": "gestures_score", "text": standard_suggestions["gestures"]},
        {"key": "expression_score", "text": standard_suggestions["expression"]},
        {"key": "eye_contact_score", "text": standard_suggestions["eye_contact"]},
        {"key": "self_touch_score", "text": standard_suggestions["self_touch"]},
        {"key": "forward_engagement_score", "text": standard_suggestions["forward_engagement"]},
        {"key": "smile_appropriateness_score", "text": standard_suggestions["smile_appropriateness"]}
    ]

    active_suggestions = []
    if idx >= 2:
        f1 = analysis_results[seconds[idx]]
        f2 = analysis_results[seconds[idx - 1]]
        f3 = analysis_results[seconds[idx - 2]]

        for cat in categories:
            f1_val = f1.get(cat["key"])
            f2_val = f2.get(cat["key"])
            f3_val = f3.get(cat["key"])

            # Check if all are < 70 and not skipped/error
            f1_active = f1_val is not None and not f1.get("skipped") and "error" not in f1 and f1_val < 70
            f2_active = f2_val is not None and not f2.get("skipped") and "error" not in f2 and f2_val < 70
            f3_active = f3_val is not None and not f3.get("skipped") and "error" not in f3 and f3_val < 70

            if f1_active and f2_active and f3_active:
                active_suggestions.append(cat["text"])

    if active_suggestions:
        return "<br><br>".join(active_suggestions)
    return "Confident physical presence maintained."

def parse_transcript(text: str) -> list:
    if not text:
        return []
    
    # Split text into lines
    lines = [line.strip() for line in text.split('\n') if line.strip()]
    turns = []
    
    # Matches HH:MM:SS, HH:MM, or MM:SS with optional AM/PM
    time_pattern = re.compile(r"^(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?$", re.IGNORECASE)
    
    i = 0
    while i < len(lines):
        # A turn starts if lines[i] is followed by a timestamp
        if i + 1 < len(lines) and time_pattern.match(lines[i+1]):
            speaker = lines[i]
            timestamp_str = lines[i+1]
            match = time_pattern.match(timestamp_str)
            g1, g2, g3, g4 = match.groups()
            
            has_ampm = g4 is not None
            ampm = g4.upper() if has_ampm else ""
            
            if g3 is not None:
                # We have three parts: HH:MM:SS
                h = int(g1)
                m = int(g2)
                s = int(g3)
            else:
                # We have two parts: HH:MM (if AM/PM is present) or MM:SS (if no AM/PM)
                if has_ampm:
                    h = int(g1)
                    m = int(g2)
                    s = 0
                else:
                    h = 0
                    m = int(g1)
                    s = int(g2)
            
            # Convert 12-hour clock to 24-hour clock if AM/PM is present
            if has_ampm:
                if ampm == "PM" and h < 12:
                    h += 12
                elif ampm == "AM" and h == 12:
                    h = 0
            
            timestamp_seconds = h * 3600 + m * 60 + s
            
            # Read subsequent lines until we find another speaker-timestamp sequence
            text_lines = []
            i += 2
            while i < len(lines):
                # Check if the current line and the next line form a new speaker-timestamp sequence
                if i + 1 < len(lines) and time_pattern.match(lines[i+1]):
                    # We hit the next turn, stop reading text for this turn
                    break
                else:
                    text_lines.append(lines[i])
                    i += 1
            
            turns.append({
                'speaker': speaker,
                'timestamp_str': timestamp_str,
                'timestamp_seconds': timestamp_seconds,
                'text': " ".join(text_lines)
            })
        else:
            i += 1
            
    return turns

def get_active_turns(turns: list, target_seconds: int) -> list:
    if not turns:
        return []
    sorted_turns = sorted(turns, key=lambda x: x['timestamp_seconds'])
    active_timestamp = None
    for turn in sorted_turns:
        if turn['timestamp_seconds'] <= target_seconds:
            active_timestamp = turn['timestamp_seconds']
            
    if active_timestamp is None:
        active_timestamp = sorted_turns[0]['timestamp_seconds']
        
    return [t for t in sorted_turns if t['timestamp_seconds'] == active_timestamp]

def analyze_crops(crops_dir: str, vlm_url: str, api_key: str, vlm_model: str, output_file: str, temperature: float, max_tokens: int, transcript: str = None, start_time: str = None, only_speaking: bool = False):
    crops_path = Path(crops_dir)
    if not crops_path.exists() or not crops_path.is_dir():
        raise FileNotFoundError(f"Crops directory not found: {crops_dir}")
        
    # Discover crops and sort by timestamp
    crop_files = []
    # Pattern: crop_sec_(\d+).png
    pattern = re.compile(r"crop_sec_(\d+)\.png")
    for f in crops_path.iterdir():
        if f.is_file() and f.suffix.lower() == ".png":
            match = pattern.match(f.name)
            if match:
                sec = int(match.group(1))
                crop_files.append((sec, f))
                
    crop_files.sort(key=lambda x: x[0])
    
    if not crop_files:
        print(f"No valid crop images found in {crops_dir}")
        return
        
    print(f"Found {len(crop_files)} crops in {crops_dir}. Starting VLM body language analysis...")
    
    # Base VLM URL cleanup
    if vlm_url.endswith("/"):
        vlm_url = vlm_url[:-1]
    completions_url = f"{vlm_url}/chat/completions"
    
    headers = {
        "Content-Type": "application/json"
    }
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
        
    # Prompt asking for body language analysis
    prompt_base = (
        "You are an expert non-verbal communication and behavioral analyst. Analyze this video frame of an interviewee.\n"
        "You must assess their body language at this specific second along 8 dimensions: Posture, Gestures, Expression, Eye Contact, Self-Touch Frequency, Forward Engagement, Smile Appropriateness, and Overall State.\n\n"
        "DUAL-ROLE EVALUATION INSTRUCTIONS:\n"
        "1. If the interviewer is speaking (or if there is no active speech context): Focus entirely on how well the candidate is LISTENING to the interviewer. "
        "Evaluate their attentiveness, active listening signs (e.g., nodding, engaged learning, steady eye contact), receptiveness, and listening posture.\n"
        "2. If the candidate is speaking: Focus on their SPEAKING DELIVERY (speaking posture, active illustrative hand gestures, expressiveness, confidence, and delivery presence).\n\n"
        "GRADING RUBRIC (Score out of 100 for each attribute individually):\n"
        "- 90-100: Exceptional. Perfect form, completely natural, stable, and highly confident.\n"
        "- 75-89: Good. Professional form with only minor, occasional inconsistencies.\n"
        "- 60-74: Fair. Visible tension, slouching, fidgeting, or inconsistent eye contact. Needs correction.\n"
        "- Below 60: Poor. Major slouch, continuous fidgeting, looking away entirely, or extremely tense facial expression.\n\n"
        "Be extremely strict and critical. Do not default to middle scores (e.g., 58-62) unless the performance truly warrants exactly that. Grade each category independently based on the visual evidence.\n"
        "CRITICAL SCORING RULES:\n"
        "- Score low (below 70) if there are no gestures visible.\n"
        "- Score low (below 70) if eye contact is maintained correctly with the camera (be critical of staring or unnatural gaze, or if it is not maintained correctly).\n"
        "- Score low (below 70) if the smile is not there or if it is not appropriate for an interview.\n"
        "- Score low (below 70) if the expressions are not professional.\n"
        "Note on Self-Touch: A higher score is given when the person is NOT touching him/herself. E.g., 90-100 if hands are resting flat or relaxed, below 75 or lower if touching face, hair, neck, nose, or mouth.\n\n"
    )
    
    prompt_suffix = (
        "Provide the analysis as a clean JSON object with the following fields:\n"
        "- posture: string (MUST be exactly 1-3 words, e.g. 'slouched forward' or 'straight and engaged')\n"
        "- posture_score: integer (0 to 100 score, based on the grading rubric)\n"
        "- gestures: string (MUST be exactly 1-3 words, e.g. 'fidgeting' or 'relaxed hands')\n"
        "- gestures_score: integer (0 to 100 score, based on the grading rubric)\n"
        "- expression: string (MUST be exactly 1-3 words, e.g. 'tense frown' or 'natural smile')\n"
        "- expression_score: integer (0 to 100 score, based on the grading rubric)\n"
        "- eye_contact: string (MUST be exactly 1-3 words, e.g. 'looking away' or 'steady at camera')\n"
        "- eye_contact_score: integer (0 to 100 score, based on the grading rubric)\n"
        "- self_touch: string (MUST be exactly 1-3 words, e.g. 'no self-touch' or 'touching hair')\n"
        "- self_touch_score: integer (0 to 100 score, higher score if the person is NOT touching him/herself)\n"
        "- forward_engagement: string (MUST be exactly 1-3 words, e.g. 'leaning forward' or 'leaning back')\n"
        "- forward_engagement_score: integer (0 to 100 score, based on the grading rubric)\n"
        "- smile_appropriateness: string (MUST be exactly 1-3 words, e.g. 'natural smile' or 'forced grin')\n"
        "- smile_appropriateness_score: integer (0 to 100 score, based on the grading rubric)\n"
        "- overall_state: string (MUST be exactly 1-3 words, e.g. 'anxious' or 'confident')\n"
        "- overall_state_score: integer (0 to 100 score, based on the grading rubric)\n\n"
        "CRITICAL LENGTH CONSTRAINTS:\n"
        "All string values in the JSON (posture, gestures, expression, eye_contact, self_touch, forward_engagement, smile_appropriateness, overall_state) MUST be strictly between 1 and 3 words in length. Do NOT write sentences or explanations in these fields. Keep them extremely short.\n\n"
        "CRITICAL RULES - SILENT COMPLIANCE REQUIRED:\n"
        "1. Output ONLY a valid JSON object. Do NOT wrap the JSON in markdown code blocks (do NOT use ```json or ```). The response MUST start exactly with the character '{' and end exactly with the character '}'.\n"
        "2. Absolutely NO thinking process, explanation, reasoning, preamble, introduction, or postscript. Do NOT output `<think>` or `</think>` tags. The output must contain nothing except the raw JSON object.\n"
        "3. The output JSON object MUST contain all the fields listed above exactly. Do not output overall score or suggestions.\n"
        "4. Do not include trailing commas in the JSON object. Ensure the output is a perfectly parseable JSON.\n\n"
        "JSON Example:\n"
        "{\n"
        '  "posture": "straight and engaged",\n'
        '  "posture_score": 95,\n'
        '  "gestures": "relaxed hands",\n'
        '  "gestures_score": 85,\n'
        '  "expression": "warm smile",\n'
        '  "expression_score": 90,\n'
        '  "eye_contact": "steady looking at camera",\n'
        '  "eye_contact_score": 92,\n'
        '  "self_touch": "no self-touch",\n'
        '  "self_touch_score": 95,\n'
        '  "forward_engagement": "leaning forward",\n'
        '  "forward_engagement_score": 90,\n'
        '  "smile_appropriateness": "natural smile",\n'
        '  "smile_appropriateness_score": 95,\n'
        '  "overall_state": "confident",\n'
        '  "overall_state_score": 90\n'
        "}"
    )
    
    # Parse transcript turns if provided
    turns = parse_transcript(transcript) if transcript else []
    
    analysis_results = {}
    
    for sec, img_path in crop_files:
        print(f"\nAnalyzing Frame for Second {sec:04d} ({img_path.name})...")
        
        # Check if we should skip this frame because only candidate speaking is processed
        should_skip = False
        if only_speaking and turns:
            start_seconds = turns[0]['timestamp_seconds']
            if start_time:
                st_match = re.match(r"^(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?$", start_time.strip(), re.IGNORECASE)
                if st_match:
                    g1, g2, g3, g4 = st_match.groups()
                    has_ampm = g4 is not None
                    ampm = g4.upper() if has_ampm else ""
                    if g3 is not None:
                        h = int(g1)
                        m = int(g2)
                        s = int(g3)
                    else:
                        if has_ampm:
                            h = int(g1)
                            m = int(g2)
                            s = 0
                        else:
                            h = 0
                            m = int(g1)
                            s = int(g2)
                    if has_ampm:
                        if ampm == "PM" and h < 12:
                            h += 12
                        elif ampm == "AM" and h == 12:
                            h = 0
                    start_seconds = h * 3600 + m * 60 + s
            
            target_seconds = start_seconds + sec
            active_turns = get_active_turns(turns, target_seconds)
            if active_turns:
                first_speaker = turns[0]['speaker']
                is_candidate_speaking = any(
                    t['speaker'] != first_speaker
                    for t in active_turns
                )
                if not is_candidate_speaking:
                    should_skip = True
            else:
                should_skip = True
                
        if should_skip:
            print(f"  Second {sec:04d}: Interviewer speaking (or no active speech). Skipping...")
            skipped_result = {
                "posture": "Skipped",
                "gestures": "Skipped",
                "expression": "Skipped",
                "eye_contact": "Skipped",
                "self_touch": "Skipped",
                "forward_engagement": "Skipped",
                "smile_appropriateness": "Skipped",
                "overall_state": "Skipped",
                "score": None,
                "suggestion": "Skipped (Interviewer Speaking)",
                "skipped": True
            }
            normalized = normalize_analysis_result(skipped_result)
            analysis_results[sec] = normalized
            
            # Save individual JSON next to cropped image
            try:
                frame_json_path = img_path.with_suffix(".json")
                with open(frame_json_path, "w", encoding="utf-8") as f:
                    json.dump(normalized, f, indent=2)
                print(f"  Saved individual frame analysis to {frame_json_path.name}")
            except Exception as save_err:
                print(f"  Warning: Failed to save individual frame JSON: {save_err}")
                
            continue

        b64_img = image_to_base64(img_path)
        
        prompt = prompt_base
        if turns:
            # Determine start seconds
            start_seconds = turns[0]['timestamp_seconds']
            if start_time:
                # Support both HH:MM:SS, HH:MM, and MM:SS formats with optional AM/PM
                st_match = re.match(r"^(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?$", start_time.strip(), re.IGNORECASE)
                if st_match:
                    g1, g2, g3, g4 = st_match.groups()
                    has_ampm = g4 is not None
                    ampm = g4.upper() if has_ampm else ""
                    if g3 is not None:
                        h = int(g1)
                        m = int(g2)
                        s = int(g3)
                    else:
                        if has_ampm:
                            h = int(g1)
                            m = int(g2)
                            s = 0
                        else:
                            h = 0
                            m = int(g1)
                            s = int(g2)
                    if has_ampm:
                        if ampm == "PM" and h < 12:
                            h += 12
                        elif ampm == "AM" and h == 12:
                            h = 0
                    start_seconds = h * 3600 + m * 60 + s
            
            target_seconds = start_seconds + sec
            active_turns = get_active_turns(turns, target_seconds)
            is_user_speaking = False
            if active_turns:
                dialogue_lines = [f"- {t['speaker']}: \"{t['text']}\"" for t in active_turns]
                prompt += "Dialogue Context at this second of the interview:\n" + "\n".join(dialogue_lines) + "\n\n"
                
                # Using the sequence of turns: first speaker is the interviewer
                first_speaker = turns[0]['speaker']
                is_user_speaking = any(
                    t['speaker'] != first_speaker
                    for t in active_turns
                )
            else:
                prompt += (
                    f"Context: To help you align their physical behavior with what they are speaking, here is the full transcript of the interview:\n"
                    f"\"\"\"\n{transcript}\n\"\"\"\n\n"
                )
            prompt += f"You are analyzing the specific frame at timestamp: Second {sec}s.\n\n"
            
            if active_turns:
                if is_user_speaking:
                    prompt += "CRITICAL ANALYSIS DIRECTIVE:\nAt this second, the candidate is speaking/responding. Focus on their communication behavior: speaking posture, active hand gestures, facial expressions, eye contact while speaking, and overall delivery confidence.\n\n"
                else:
                    prompt += "CRITICAL ANALYSIS DIRECTIVE:\nAt this second, the interviewer is speaking and the candidate is listening. Focus entirely on how well the candidate is LISTENING to the interviewer: attentiveness, engagement, nodding, eye contact, receptiveness, and listening posture.\n\n"
            else:
                prompt += "CRITICAL ANALYSIS DIRECTIVE:\nNo active dialogue context for this exact second. Focus on the candidate's active listening behavior: attentiveness, nodding, posture, eye contact, and receptiveness as a default.\n\n"
        elif transcript:
            prompt += (
                f"Context: To help you align their physical behavior with what they are speaking, here is the full transcript of the interview:\n"
                f"\"\"\"\n{transcript}\n\"\"\"\n\n"
                f"You are analyzing the specific frame at timestamp: Second {sec}s.\n\n"
                "CRITICAL ANALYSIS DIRECTIVE:\nFocus on the candidate's active listening behavior: attentiveness, nodding, posture, eye contact, and receptiveness as a default.\n\n"
            )
            
        prompt += prompt_suffix
        
        # Build payload
        payload = {
            "model": vlm_model,
            "messages": [
                {
                    "role": "user",
                    "content": [
                        {
                            "type": "text",
                            "text": prompt
                        },
                        {
                            "type": "image_url",
                            "image_url": {
                                "url": f"data:image/png;base64,{b64_img}"
                            }
                        }
                    ]
                }
            ],
            "temperature": temperature,
            "max_tokens": max_tokens
        }
        
        # Call VLM with retries for rate-limiting (429)
        max_retries = 5
        attempt = 0
        success = False
        response_text = ""
        
        while attempt < max_retries and not success:
            attempt += 1
            try:
                response = requests.post(completions_url, json=payload, headers=headers, timeout=120)
                if response.status_code == 429:
                    retry_after = 10 + attempt * 5
                    print(f"  Rate limited (429). Retrying in {retry_after}s... (attempt {attempt}/{max_retries})")
                    time.sleep(retry_after)
                    continue
                elif response.status_code != 200:
                    print(f"  Error: Server returned status code {response.status_code}. Response: {response.text}")
                    time.sleep(5)
                    continue
                    
                res_data = response.json()
                response_text = res_data["choices"][0]["message"]["content"]
                success = True
            except Exception as e:
                print(f"  Network error on attempt {attempt}: {e}")
                time.sleep(5)
                
        if success:
            parsed_analysis = clean_json_response(response_text)
            normalized = normalize_analysis_result(parsed_analysis)
            analysis_results[sec] = normalized
            normalized["suggestion"] = compute_consecutive_suggestions(analysis_results, sec)
            print(f"  Second {sec:04d} Analysis: {normalized.get('overall_state', 'N/A')} | Score: {normalized.get('score', 'N/A')}/100")
            
            # Save individual JSON next to cropped image
            try:
                frame_json_path = img_path.with_suffix(".json")
                with open(frame_json_path, "w", encoding="utf-8") as f:
                    json.dump(normalized, f, indent=2)
                print(f"  Saved individual frame analysis to {frame_json_path.name}")
            except Exception as save_err:
                print(f"  Warning: Failed to save individual frame JSON: {save_err}")
        else:
            print(f"  Failed to analyze crop for second {sec:04d} after {max_retries} attempts.")
            analysis_results[sec] = normalize_analysis_result({"error": "Inference failed"})
            
    # Group and compress timeline observations to reduce token count and prevent reasoning truncation
    categories = [
        {"key": "posture", "score_key": "posture_score", "name": "Posture", "ref_img": "correct_posture.png"},
        {"key": "gestures", "score_key": "gestures_score", "name": "Gestures", "ref_img": "correct_gestures.png"},
        {"key": "expression", "score_key": "expression_score", "name": "Expression", "ref_img": "correct_expression.png"},
        {"key": "eye_contact", "score_key": "eye_contact_score", "name": "Eye Contact", "ref_img": "correct_eye_contact.png"},
        {"key": "self_touch", "score_key": "self_touch_score", "name": "Self-Touch Frequency", "ref_img": "correct_self_touch.png"},
        {"key": "forward_engagement", "score_key": "forward_engagement_score", "name": "Forward Engagement", "ref_img": "correct_forward_engagement.png"},
        {"key": "smile_appropriateness", "score_key": "smile_appropriateness_score", "name": "Smile Appropriateness", "ref_img": "correct_smile_appropriateness.png"}
    ]
    
    strengths_list = []
    weaknesses_list = []
    
    timeline_text = ""
    for cat in categories:
        good_seconds = []
        bad_seconds = []
        total_score = 0
        count = 0
        
        for sec, res in sorted(analysis_results.items()):
            if "error" not in res and not res.get("skipped"):
                score = res.get(cat["score_key"])
                desc = res.get(cat["key"])
                if score is not None:
                    total_score += score
                    count += 1
                    if score >= 80:
                        good_seconds.append((sec, desc))
                    elif score < 70:
                        bad_seconds.append((sec, desc))
                        
        avg = round(total_score / count) if count > 0 else 0
        
        # Classification: strength if >= 85, weakness if < 85
        if avg >= 85:
            strengths_list.append(cat["name"])
        else:
            weaknesses_list.append(cat["name"])
            
        timeline_text += f"### {cat['name']} (Average Score: {avg}/100)\n"
        
        if good_seconds:
            desc_map = {}
            for sec, desc in good_seconds:
                clean_desc = (desc or "good").lower().strip()
                if clean_desc not in desc_map:
                    desc_map[clean_desc] = []
                desc_map[clean_desc].append(f"{sec}s")
            timeline_text += "- Key Strengths:\n"
            for desc, secs in desc_map.items():
                timeline_text += f"  * {desc} (observed at seconds: {', '.join(secs)})\n"
        else:
            timeline_text += "- Key Strengths: None noted.\n"
            
        if bad_seconds:
            desc_map = {}
            for sec, desc in bad_seconds:
                clean_desc = (desc or "needs work").lower().strip()
                if clean_desc not in desc_map:
                    desc_map[clean_desc] = []
                desc_map[clean_desc].append(f"{sec}s")
            timeline_text += "- Areas to Improve:\n"
            for desc, secs in desc_map.items():
                timeline_text += f"  * {desc} (observed at seconds: {', '.join(secs)})\n"
        else:
            timeline_text += "- Areas to Improve: General stability maintained.\n"
        timeline_text += "\n"

    print("\nGenerating final Executive Behavioral Analysis Report...")
    
    strengths_str = ", ".join(strengths_list) if strengths_list else "None"
    weaknesses_str = ", ".join(weaknesses_list) if weaknesses_list else "None"
    
    summary_prompt = (
        "You are an elite executive communications coach and professional behavioral analyst. "
        "Below is a second-by-second timeline of an interviewee's non-verbal body language compiled from frame crops. "
    )
    if transcript:
        summary_prompt += (
            f"\n\nHere is the full spoken transcript of the interview to help you contextualize what the interviewee was saying during their physical behavior:\n"
            f"\"\"\"\n{transcript}\n\"\"\"\n\n"
        )
    
    summary_prompt += (
        f"Based on the average scores, the candidate's metrics have been classified as:\n"
        f"- KEY STRENGTHS (Average Score >= 85): {strengths_str}\n"
        f"- AREAS TO IMPROVE (Average Score < 85): {weaknesses_str}\n\n"
        "Analyze this timeline holistically and synthesize a highly simplified, user-friendly Executive Behavioral Feedback Report.\n\n"
        "CRITICAL RULES:\n"
        "1. Use simple English (around Grade 5 level). Avoid complicated words, jargon, and overly long sentences.\n"
        "2. Keep it very concise (minimal words). Every point should be straightforward and direct.\n"
        f"3. You MUST place each of the 7 metrics under the correct section based on the classification above:\n"
        f"   - Place these categories under Key Strengths: {strengths_str}\n"
        f"   - Place these categories under Areas to Improve: {weaknesses_str}\n"
        "4. Both strengths and weaknesses MUST cover their respective classified categories. Do NOT skip any category, and do NOT put a category in the wrong section.\n"
        "5. LENGTH RULES:\n"
        "   - For each Strength: Keep it short, maximum 1-2 lines. Briefly describe the positive behavior and cite seconds.\n"
        "   - For each Weakness: Keep it short, maximum 3-4 lines. Explain the specific weakness observed, cite seconds, and state how to improve it.\n"
        "6. Under each weakness bullet point, you MUST include the exact Markdown image syntax showing the correct way to improve:\n"
        "   - For Posture: `  ![Correct Posture](static/reference/correct_posture.png)`\n"
        "   - For Gestures: `  ![Correct Gestures](static/reference/correct_gestures.png)`\n"
        "   - For Expression: `  ![Correct Expression](static/reference/correct_expression.png)`\n"
        "   - For Eye Contact: `  ![Correct Eye Contact](static/reference/correct_eye_contact.png)`\n"
        "   - For Self-Touch Frequency: `  ![Correct Self-Touch](static/reference/correct_self_touch.png)`\n"
        "   - For Forward Engagement: `  ![Correct Forward Engagement](static/reference/correct_forward_engagement.png)`\n"
        "   - For Smile Appropriateness: `  ![Correct Smile Appropriateness](static/reference/correct_smile_appropriateness.png)`\n"
        "   (Note: Use these exact reference image paths. Group the image under the list item by using two leading spaces before the markdown image syntax!)\n"
        "7. Absolutely NO thinking process, explanation, reasoning, preamble, introduction, or postscript. Do NOT output `<think>` or `</think>` tags. The response MUST start directly with the heading '## Overall Assessment'.\n\n"
        "You MUST strictly follow this consistent format in your Markdown report:\n\n"
        "## Overall Assessment\n"
        "*   **Executive Summary:** [A simple, high-level 1-2 sentence overview in simple English of overall presence.]\n"
        "*   **Overall Score:** [Average score calculated from timeline]% - [Verdict: Excellent, Confident, Average, or Needs Work]\n\n"
        "## Key Strengths\n"
    )
    
    if strengths_list:
        for s in strengths_list:
            summary_prompt += f"*   **Strength - {s}:** [1-2 lines, citing seconds, e.g. Sitting straight and tall shows confidence (Second 12s).]\n"
    else:
        summary_prompt += "*   None.\n"
        
    summary_prompt += "\n## Areas to Improve\n"
    if weaknesses_list:
        for w in weaknesses_list:
            ref_file = "correct_posture.png"
            if w == "Gestures": ref_file = "correct_gestures.png"
            elif w == "Expression": ref_file = "correct_expression.png"
            elif w == "Eye Contact": ref_file = "correct_eye_contact.png"
            elif w == "Self-Touch Frequency": ref_file = "correct_self_touch.png"
            elif w == "Forward Engagement": ref_file = "correct_forward_engagement.png"
            elif w == "Smile Appropriateness": ref_file = "correct_smile_appropriateness.png"
            
            summary_prompt += (
                f"*   **Weakness - {w}:** [3-4 lines, citing seconds. Explain what the weakness was, why it is an issue, and how to improve it.]\n"
                f"  ![Correct {w}](static/reference/{ref_file})\n"
            )
    else:
        summary_prompt += "*   None.\n"
        
    summary_prompt += f"\nTimeline Data:\n{timeline_text}"

    summary_payload = {
        "model": vlm_model,
        "messages": [
            {
                "role": "user",
                "content": summary_prompt
            }
        ],
        "temperature": 0.2,
        "max_tokens": max_tokens
    }

    summary_text = "Failed to compile the executive summary."
    try:
        response = requests.post(completions_url, json=summary_payload, headers=headers, timeout=180)
        if response.status_code == 200:
            res_data = response.json()
            summary_text = res_data["choices"][0]["message"]["content"]
        else:
            print(f"Error generating summary: Status code {response.status_code}. Response: {response.text}")
    except Exception as e:
        print(f"Network error while generating summary: {e}")

    # Save combined JSON results
    out_path = Path(output_file)
    output_data = {
        "executive_summary": summary_text,
        "timeline": analysis_results
    }
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(output_data, f, indent=2)
    print(f"\nSuccessfully saved structured analysis JSON to {out_path.resolve()}")

    # Save readable Markdown report
    report_path = out_path.with_suffix(".md")
    with open(report_path, "w", encoding="utf-8") as f:
        f.write(f"# Executive Behavioral Analysis Report\n\n")
        if transcript:
            f.write(f"*Context: Spoken transcript was provided and aligned with behavioral timeline.*\n\n")
        f.write(summary_text)
    print(f"Successfully saved readable Markdown report to {report_path.resolve()}")

def main():
    parser = argparse.ArgumentParser(description="Run VLM inference frame-by-frame on cropped interview images.")
    parser.add_argument("--crops-dir", default="person_crops", help="Directory containing cropped person frames")
    parser.add_argument("--vlm-url", default="https://generativelanguage.googleapis.com/v1beta/openai/", help="VLM endpoint base URL")
    parser.add_argument("--vlm-key", default=None, help="VLM API Key (if omitted, reads GEMINI_API_KEY or OPENAI_API_KEY environment variable)")
    parser.add_argument("--vlm-model", default="gemini-1.5-flash", help="VLM model name")
    parser.add_argument("--output", default="vlm_analysis_results.json", help="Output JSON results filename")
    parser.add_argument("--temp", type=float, default=0.0, help="Inference temperature")
    parser.add_argument("--tokens", type=int, default=1024, help="Max tokens to generate")
    parser.add_argument("--transcript", "-t", default=None, help="Path to transcript text file")
    parser.add_argument("--start-time", "-s", default=None, help="Video start clock time (HH:MM:SS)")
    parser.add_argument("--only-speaking", action="store_true", help="Process only frames where the candidate is speaking")
    
    args = parser.parse_args()
    
    # Resolve API Key
    api_key = args.vlm_key
    if not api_key:
        api_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("OPENAI_API_KEY")
        
    if not api_key and "localhost" not in args.vlm_url:
        print("Warning: No VLM API Key provided. Set GEMINI_API_KEY/OPENAI_API_KEY env variables or pass --vlm-key.")
        
    # Read transcript if provided
    transcript_content = None
    if args.transcript:
        transcript_path = Path(args.transcript)
        if transcript_path.exists() and transcript_path.is_file():
            print(f"Reading transcript file: {args.transcript}")
            with open(transcript_path, "r", encoding="utf-8") as f:
                transcript_content = f.read().strip()
        else:
            print(f"Warning: Transcript file not found at {args.transcript}")
        
    try:
        analyze_crops(
            crops_dir=args.crops_dir,
            vlm_url=args.vlm_url,
            api_key=api_key,
            vlm_model=args.vlm_model,
            output_file=args.output,
            temperature=args.temp,
            max_tokens=args.tokens,
            transcript=transcript_content,
            start_time=args.start_time,
            only_speaking=args.only_speaking
        )
    except Exception as e:
        print(f"Error executing analysis: {e}")

if __name__ == "__main__":
    main()
