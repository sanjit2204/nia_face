// app.js - Interview Body Language Analyzer Frontend Logic

document.addEventListener('DOMContentLoaded', () => {
    // Global regex for matching timestamps
    const timeRegex = /^(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?$/i;

    // State
    let state = {
        processing: false,
        videoData: null,
        analyses: {}, // maps second -> VLM analysis output
        executiveSummary: "", // stores raw executive summary markdown
        scoreChart: null,
        activeFilter: 'all'
    };

    // DOM Elements
    const dropzone = document.getElementById('dropzone');
    const fileInput = document.getElementById('file-input');
    const selectVideoBtn = document.getElementById('select-video-btn');
    const clearWorkspaceBtn = document.getElementById('clear-workspace-btn');
    const downloadJsonBtn = document.getElementById('download-json-btn');
    const downloadMdBtn = document.getElementById('download-md-btn');
    const emptyState = document.getElementById('empty-state');
    const resultsDashboard = document.getElementById('results-dashboard');
    const timelineGrid = document.getElementById('timeline-grid');

    // Chart, Filters, Modal Elements
    const timelineFilter = document.getElementById('timeline-filter');
    const comparisonModal = document.getElementById('comparison-modal');
    const closeModalBtn = document.getElementById('close-modal-btn');
    const modalCropSec = document.getElementById('modal-crop-sec');
    const modalCropImg = document.getElementById('modal-crop-img');
    const modalRefName = document.getElementById('modal-ref-name');
    const modalRefImg = document.getElementById('modal-ref-img');
    const modalFeedbackDesc = document.getElementById('modal-feedback-desc');

    // Config Elements
    const yoloConfInput = document.getElementById('yolo-conf');
    const yoloConfVal = document.getElementById('yolo-conf-val');
    const frameStepInput = document.getElementById('frame-step');
    const frameStepVal = document.getElementById('frame-step-val');
    const processOnlySpeakingInput = document.getElementById('process-only-speaking');
    const vlmProviderSelect = document.getElementById('vlm-provider');
    const vlmUrlInput = document.getElementById('vlm-url');
    const vlmKeyInput = document.getElementById('vlm-key');
    const vlmModelInput = document.getElementById('vlm-model');
    const togglePasswordBtn = document.querySelector('.toggle-password');
    const toggleAdvancedBtn = document.getElementById('toggle-advanced-btn');
    const advancedSettings = document.getElementById('advanced-settings');
    const vlmTemperatureInput = document.getElementById('vlm-temperature');
    const vlmTokensInput = document.getElementById('vlm-tokens');
    const vlmTranscriptInput = document.getElementById('vlm-transcript');
    const vlmTranscriptStartInput = document.getElementById('vlm-transcript-start');

    // Summary Cards Elements
    const summaryModelName = document.getElementById('summary-model-name');
    const reportTimestamp = document.getElementById('report-timestamp');
    const overallScoreVal = document.getElementById('overall-score-val');
    const scoreRing = document.getElementById('score-ring');
    const scoreVerdict = document.getElementById('score-verdict');
    const metricDuration = document.getElementById('metric-duration');
    const metricFrames = document.getElementById('metric-frames');
    const metricDetRate = document.getElementById('metric-det-rate');
    const reportBehavioralSummary = document.getElementById('report-behavioral-summary');

    // Status Elements
    const statusDot = document.getElementById('status-dot');
    const statusText = document.getElementById('status-text');
    const currentTimeText = document.getElementById('current-time');

    // Processing Elements
    const processingIndicator = document.getElementById('processing-indicator');
    const progressFill = document.getElementById('progress-bar-fill');
    const processingTitle = document.getElementById('processing-title');
    const processingDesc = document.getElementById('processing-desc');

    // Provider Defaults Mapping
    const providerDefaults = {
        gemini: {
            url: 'https://generativelanguage.googleapis.com/v1beta/openai/',
            model: 'gemini-1.5-flash',
            key: ''
        },
        openai: {
            url: 'https://api.openai.com/v1',
            model: 'gpt-4o-mini',
            key: ''
        },
        lmstudio: {
            url: 'http://localhost:1234/v1',
            model: 'Qwen/Qwen2-VL-7B-Instruct',
            key: ''
        },
        ollama: {
            url: 'http://localhost:11434/v1',
            model: 'llava',
            key: ''
        },
        custom: {
            url: '',
            model: '',
            key: ''
        }
    };

    // System clock
    function updateClock() {
        const now = new Date();
        const hrs = String(now.getHours()).padStart(2, '0');
        const mins = String(now.getMinutes()).padStart(2, '0');
        currentTimeText.textContent = `${hrs}:${mins}`;
    }
    updateClock();
    setInterval(updateClock, 1000);

    // Save and Load LocalStorage Configuration
    function loadSavedConfig() {
        const savedProvider = localStorage.getItem('vlm_provider');
        if (savedProvider) {
            vlmProviderSelect.value = savedProvider;
        }

        const savedUrl = localStorage.getItem('vlm_url');
        if (savedUrl !== null) vlmUrlInput.value = savedUrl;

        const savedKey = localStorage.getItem('vlm_key');
        if (savedKey !== null) vlmKeyInput.value = savedKey;

        const savedModel = localStorage.getItem('vlm_model');
        if (savedModel !== null) vlmModelInput.value = savedModel;

        const savedConf = localStorage.getItem('yolo_conf');
        if (savedConf !== null) {
            yoloConfInput.value = savedConf;
            yoloConfVal.textContent = parseFloat(savedConf).toFixed(2);
        }

        const savedFrameStep = localStorage.getItem('frame_step');
        if (savedFrameStep !== null) {
            frameStepInput.value = savedFrameStep;
            frameStepVal.textContent = savedFrameStep;
        }

        const savedTemp = localStorage.getItem('vlm_temperature');
        if (savedTemp !== null) vlmTemperatureInput.value = savedTemp;

        const savedTokens = localStorage.getItem('vlm_tokens');
        if (savedTokens !== null) vlmTokensInput.value = savedTokens;

        const savedTranscript = localStorage.getItem('vlm_transcript');
        if (savedTranscript !== null) vlmTranscriptInput.value = savedTranscript;

        const savedTranscriptStart = localStorage.getItem('vlm_transcript_start');
        if (savedTranscriptStart !== null) vlmTranscriptStartInput.value = savedTranscriptStart;

        const savedOnlySpeaking = localStorage.getItem('process_only_speaking');
        if (savedOnlySpeaking !== null) processOnlySpeakingInput.value = savedOnlySpeaking;
    }

    function saveConfigToStorage() {
        localStorage.setItem('vlm_provider', vlmProviderSelect.value);
        localStorage.setItem('vlm_url', vlmUrlInput.value.trim());
        localStorage.setItem('vlm_key', vlmKeyInput.value.trim());
        localStorage.setItem('vlm_model', vlmModelInput.value.trim());
        localStorage.setItem('yolo_conf', yoloConfInput.value);
        localStorage.setItem('frame_step', frameStepInput.value);
        localStorage.setItem('vlm_temperature', vlmTemperatureInput.value);
        localStorage.setItem('vlm_tokens', vlmTokensInput.value);
        localStorage.setItem('vlm_transcript', vlmTranscriptInput.value);
        localStorage.setItem('vlm_transcript_start', vlmTranscriptStartInput.value);
        localStorage.setItem('process_only_speaking', processOnlySpeakingInput.value);
    }

    loadSavedConfig();

    // Chart.js Score Trend Chart Initialization
    function initScoreChart() {
        const scoreChartEl = document.getElementById('score-trend-chart');
        if (!scoreChartEl) return;
        const ctx = scoreChartEl.getContext('2d');
        state.scoreChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: [],
                datasets: [{
                    label: 'Score',
                    data: [],
                    borderColor: '#00E5FF',
                    backgroundColor: 'rgba(0, 229, 255, 0.08)',
                    borderWidth: 2,
                    fill: true,
                    tension: 0.3,
                    pointRadius: 4,
                    pointHoverRadius: 6,
                    pointBackgroundColor: '#00E5FF',
                    pointHoverBackgroundColor: 'white'
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        callbacks: {
                            label: function (context) {
                                return `Score: ${context.raw}%`;
                            },
                            title: function (context) {
                                return `Second ${context[0].label}s`;
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        grid: { color: 'rgba(255, 255, 255, 0.05)' },
                        ticks: { color: '#94A3B8', font: { size: 10 } },
                        title: { display: true, text: 'Second', color: '#94A3B8', font: { size: 10 } }
                    },
                    y: {
                        min: 0,
                        max: 100,
                        grid: { color: 'rgba(255, 255, 255, 0.05)' },
                        ticks: { color: '#94A3B8', font: { size: 10 } },
                        title: { display: true, text: 'Score', color: '#94A3B8', font: { size: 10 } }
                    }
                },
                onClick: (e, elements) => {
                    if (elements && elements.length > 0) {
                        const index = elements[0].index;
                        const labelSecond = state.scoreChart.data.labels[index];
                        const second = parseInt(labelSecond, 10);
                        if (!isNaN(second)) {
                            seekVideoTo(second);
                        }
                    }
                }
            }
        });
    }

    try {
        initScoreChart();
    } catch (chartErr) {
        console.error("Failed to initialize Chart.js trend chart:", chartErr);
    }

    // Timeline Filtering Handler
    function applyTimelineFilter() {
        if (!timelineFilter) return;
        const filterVal = timelineFilter.value;
        state.activeFilter = filterVal;

        const cards = timelineGrid.querySelectorAll('.timeline-card');
        cards.forEach(card => {
            const secondStr = card.id.replace('frame-card-', '');
            const second = parseInt(secondStr, 10);
            const data = state.analyses[second];

            if (!data) {
                card.style.display = '';
                return;
            }

            let show = true;
            if (filterVal === 'all') {
                show = true;
            } else if (filterVal === 'dips') {
                show = !data.skipped && !data.error && data.score !== undefined && data.score < 70;
            } else if (filterVal === 'posture') {
                const text = ((data.suggestion || "") + " " + (data.posture || "")).toLowerCase();
                show = !data.skipped && !data.error && (text.includes("posture") || text.includes("slouch") || text.includes("sit") || text.includes("back") || text.includes("shoulder"));
            } else if (filterVal === 'gestures') {
                const text = ((data.suggestion || "") + " " + (data.gestures || "")).toLowerCase();
                show = !data.skipped && !data.error && (text.includes("gesture") || text.includes("fidget") || text.includes("hand") || text.includes("arm") || text.includes("finger"));
            } else if (filterVal === 'expression') {
                const text = ((data.suggestion || "") + " " + (data.expression || "")).toLowerCase();
                show = !data.skipped && !data.error && (text.includes("expression") || text.includes("smile") || text.includes("face") || text.includes("facial"));
            } else if (filterVal === 'eye_contact') {
                const text = ((data.suggestion || "") + " " + (data.eye_contact || "")).toLowerCase();
                show = !data.skipped && !data.error && (text.includes("eye") || text.includes("contact") || text.includes("look") || text.includes("gaze"));
            } else if (filterVal === 'self_touch') {
                const text = ((data.suggestion || "") + " " + (data.self_touch || "")).toLowerCase();
                show = !data.skipped && !data.error && (text.includes("touch") || text.includes("hair") || text.includes("face") || text.includes("neck") || text.includes("nose") || text.includes("mouth") || text.includes("hand"));
            } else if (filterVal === 'forward_engagement') {
                const text = ((data.suggestion || "") + " " + (data.forward_engagement || "")).toLowerCase();
                show = !data.skipped && !data.error && (text.includes("lean") || text.includes("forward") || text.includes("engage") || text.includes("distance") || text.includes("posture"));
            } else if (filterVal === 'smile_appropriateness') {
                const text = ((data.suggestion || "") + " " + (data.smile_appropriateness || "")).toLowerCase();
                show = !data.skipped && !data.error && (text.includes("smile") || text.includes("appropriate") || text.includes("grin") || text.includes("laugh") || text.includes("expression"));
            } else if (filterVal === 'listening') {
                show = !data.skipped && !data.error && !data.is_speaking;
            } else if (filterVal === 'speaking') {
                show = !data.skipped && !data.error && data.is_speaking;
            }

            card.style.display = show ? '' : 'none';
        });
    }

    if (timelineFilter) {
        timelineFilter.addEventListener('change', applyTimelineFilter);
    }

    // Comparison Modal Handlers
    if (closeModalBtn) {
        closeModalBtn.addEventListener('click', () => {
            comparisonModal.classList.add('hidden');
        });
    }

    if (comparisonModal) {
        comparisonModal.addEventListener('click', (e) => {
            if (e.target === comparisonModal) {
                comparisonModal.classList.add('hidden');
            }
        });
    }

    function openComparisonModal(second, category, refImgPath, feedbackText) {
        if (!comparisonModal) return;
        modalCropSec.textContent = second;

        const crop = state.videoData.crops.find(c => c.second === second);
        if (crop && crop.base64_image) {
            modalCropImg.src = `data:image/png;base64,${crop.base64_image}`;
        } else {
            modalCropImg.src = '';
        }

        modalRefName.textContent = category.charAt(0).toUpperCase() + category.slice(1);
        modalRefImg.src = refImgPath;
        modalFeedbackDesc.textContent = feedbackText || `Identified weakness in ${category} behavior. Please compare with the correct alignment above.`;

        comparisonModal.classList.remove('hidden');
    }

    function deduceReferenceCategory(suggestion, data) {
        const text = (suggestion || "").toLowerCase();
        if (text.includes("posture") || text.includes("slouch") || text.includes("sit") || text.includes("shoulder") || text.includes("back")) {
            return { category: "posture", refImg: "/static/reference/correct_posture.png" };
        }
        if (text.includes("eye") || text.includes("contact") || text.includes("look") || text.includes("gaze")) {
            return { category: "eye contact", refImg: "/static/reference/correct_eye_contact.png" };
        }
        if (text.includes("gesture") || text.includes("fidget") || text.includes("hand") || text.includes("finger") || text.includes("arm")) {
            return { category: "gestures", refImg: "/static/reference/correct_gestures.png" };
        }
        if (text.includes("expression") || text.includes("smile") || text.includes("facial") || text.includes("face") || text.includes("mouth")) {
            if (text.includes("appropriate") || text.includes("appropriateness")) {
                return { category: "smile appropriateness", refImg: "/static/reference/correct_smile_appropriateness.png" };
            }
            return { category: "expression", refImg: "/static/reference/correct_expression.png" };
        }
        if (text.includes("touch") || text.includes("hair") || text.includes("face") || text.includes("neck") || text.includes("nose") || text.includes("self-touch")) {
            return { category: "self touch", refImg: "/static/reference/correct_self_touch.png" };
        }
        if (text.includes("lean") || text.includes("forward") || text.includes("engage") || text.includes("engagement")) {
            return { category: "forward engagement", refImg: "/static/reference/correct_forward_engagement.png" };
        }

        const post = (data.posture || "").toLowerCase();
        const eye = (data.eye_contact || "").toLowerCase();
        const gest = (data.gestures || "").toLowerCase();
        const expr = (data.expression || "").toLowerCase();
        const touch = (data.self_touch || "").toLowerCase();
        const lean = (data.forward_engagement || "").toLowerCase();
        const smile = (data.smile_appropriateness || "").toLowerCase();

        if (post.includes("slouch") || post.includes("rigid") || post.includes("lean")) {
            return { category: "posture", refImg: "/static/reference/correct_posture.png" };
        }
        if (eye.includes("away") || eye.includes("down") || eye.includes("low")) {
            return { category: "eye contact", refImg: "/static/reference/correct_eye_contact.png" };
        }
        if (gest.includes("fidget") || gest.includes("nervous") || gest.includes("stiff")) {
            return { category: "gestures", refImg: "/static/reference/correct_gestures.png" };
        }
        if (touch.includes("touch") || touch.includes("hair") || touch.includes("face") || touch.includes("neck")) {
            return { category: "self touch", refImg: "/static/reference/correct_self_touch.png" };
        }
        if (lean.includes("back") || lean.includes("side") || lean.includes("slouch")) {
            return { category: "forward engagement", refImg: "/static/reference/correct_forward_engagement.png" };
        }
        if (smile.includes("tense") || smile.includes("forced") || smile.includes("flat") || smile.includes("unsmiling")) {
            return { category: "smile appropriateness", refImg: "/static/reference/correct_smile_appropriateness.png" };
        }
        if (expr.includes("flat") || expr.includes("unsmiling") || expr.includes("tense")) {
            return { category: "expression", refImg: "/static/reference/correct_expression.png" };
        }

        return { category: "posture", refImg: "/static/reference/correct_posture.png" };
    }

    // Event listeners
    yoloConfInput.addEventListener('input', (e) => {
        yoloConfVal.textContent = parseFloat(e.target.value).toFixed(2);
        saveConfigToStorage();
    });

    frameStepInput.addEventListener('input', (e) => {
        frameStepVal.textContent = e.target.value;
        saveConfigToStorage();
    });

    processOnlySpeakingInput.addEventListener('change', saveConfigToStorage);

    vlmUrlInput.addEventListener('input', saveConfigToStorage);
    vlmKeyInput.addEventListener('input', saveConfigToStorage);
    vlmModelInput.addEventListener('input', saveConfigToStorage);
    vlmTemperatureInput.addEventListener('input', saveConfigToStorage);
    vlmTokensInput.addEventListener('input', saveConfigToStorage);
    vlmTranscriptInput.addEventListener('input', saveConfigToStorage);
    vlmTranscriptStartInput.addEventListener('input', saveConfigToStorage);

    vlmProviderSelect.addEventListener('change', (e) => {
        const provider = e.target.value;
        const defaults = providerDefaults[provider];
        if (defaults) {
            vlmUrlInput.value = defaults.url;
            vlmModelInput.value = defaults.model;
            if (defaults.key !== undefined) vlmKeyInput.value = defaults.key;
            saveConfigToStorage();
        }
    });

    togglePasswordBtn.addEventListener('click', () => {
        const type = vlmKeyInput.getAttribute('type') === 'password' ? 'text' : 'password';
        vlmKeyInput.setAttribute('type', type);
        const icon = togglePasswordBtn.querySelector('i');
        icon.className = type === 'text' ? 'fa-regular fa-eye-slash' : 'fa-regular fa-eye';
    });

    toggleAdvancedBtn.addEventListener('click', () => {
        advancedSettings.classList.toggle('hidden');
        const icon = toggleAdvancedBtn.querySelector('i');
        icon.className = advancedSettings.classList.contains('hidden') ? 'fa-solid fa-chevron-down' : 'fa-solid fa-chevron-up';
    });

    clearWorkspaceBtn.addEventListener('click', () => {
        state.videoData = null;
        state.analyses = {};
        state.executiveSummary = "";
        timelineGrid.innerHTML = '';
        emptyState.classList.remove('hidden');
        resultsDashboard.classList.add('hidden');
        downloadJsonBtn.classList.add('hidden');
        downloadMdBtn.classList.add('hidden');
        fileInput.value = '';

        if (state.scoreChart) {
            state.scoreChart.data.labels = [];
            state.scoreChart.data.datasets[0].data = [];
            state.scoreChart.update();
        }
        if (timelineFilter) {
            timelineFilter.value = 'all';
        }

        const videoElement = document.getElementById('interview-video');
        if (videoElement) {
            videoElement.removeAttribute('src');
            videoElement.load();
        }
    });

    // Helper to download files
    function downloadBlob(content, filename, contentType) {
        const blob = new Blob([content], { type: contentType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    downloadJsonBtn.addEventListener('click', () => {
        if (!state.analyses || Object.keys(state.analyses).length === 0) return;
        const outputData = {
            executive_summary: state.executiveSummary,
            timeline: state.analyses
        };
        const jsonStr = JSON.stringify(outputData, null, 2);
        downloadBlob(jsonStr, 'vlm_analysis_results.json', 'application/json');
    });

    downloadMdBtn.addEventListener('click', () => {
        if (!state.executiveSummary) return;
        let mdText = `# Executive Behavioral Analysis Report\n\n`;
        const transcript = vlmTranscriptInput.value.trim();
        if (transcript) {
            mdText += `*Context: Spoken transcript was provided and aligned with behavioral timeline.*\n\n`;
        }
        mdText += state.executiveSummary;
        downloadBlob(mdText, 'vlm_analysis_results.md', 'text/markdown');
    });

    reportBehavioralSummary.addEventListener('click', (e) => {
        const link = e.target.closest('.timestamp-seek-link');
        if (link) {
            const sec = parseInt(link.getAttribute('data-second'), 10);
            if (!isNaN(sec)) {
                seekVideoTo(sec);
            }
        }
    });

    selectVideoBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => {
        if (e.target.files.length > 0) {
            processVideoFile(e.target.files[0]);
        }
    });

    // Drag and drop
    ['dragenter', 'dragover'].forEach(name => {
        dropzone.addEventListener(name, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropzone.classList.add('dragover');
        }, false);
    });

    ['dragleave', 'drop'].forEach(name => {
        dropzone.addEventListener(name, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropzone.classList.remove('dragover');
        }, false);
    });

    dropzone.addEventListener('drop', (e) => {
        const files = e.dataTransfer.files;
        if (files.length > 0) {
            processVideoFile(files[0]);
        }
    });

    // Bounding Box extraction step
    async function processVideoFile(file) {
        if (state.processing) return;
        state.processing = true;
        state.analyses = {};
        state.executiveSummary = "";

        // Reset display & setup local video playback
        emptyState.classList.add('hidden');
        resultsDashboard.classList.add('hidden');
        timelineGrid.innerHTML = '';
        downloadJsonBtn.classList.add('hidden');
        downloadMdBtn.classList.add('hidden');

        const videoElement = document.getElementById('interview-video');
        if (videoElement) {
            const fileURL = URL.createObjectURL(file);
            videoElement.src = fileURL;
            videoElement.load();
        }

        // Loader status
        processingIndicator.classList.remove('hidden');
        processingTitle.textContent = "Processing Interview Video...";
        const frameStepVal = parseInt(frameStepInput.value, 10);
        processingDesc.textContent = `Uploading video file and running frame extraction (1 frame per ${frameStepVal}s)...`;
        progressFill.style.width = "30%";

        const formData = new FormData();
        formData.append('file', file);
        formData.append('conf', parseFloat(yoloConfInput.value));
        formData.append('frame_step', frameStepVal);

        try {
            const response = await fetch('/process-video', {
                method: 'POST',
                body: formData
            });

            if (!response.ok) {
                const err = await response.json();
                throw new Error(err.detail || 'Video processing failed.');
            }

            const data = await response.json();
            state.videoData = data;

            // YOLO crop rendering and VLM loop initialization
            progressFill.style.width = "60%";
            await runVlmAnalysisLoop();

        } catch (e) {
            console.error(e);
            alert(`Error: ${e.message}`);
            emptyState.classList.remove('hidden');
        } finally {
            state.processing = false;
            processingIndicator.classList.add('hidden');
        }
    }

    // Sequentially calls VLM for each frame
    async function runVlmAnalysisLoop() {
        const crops = state.videoData.crops;
        const total = crops.length;

        // Show the results section immediately so users can watch frames get processed
        resultsDashboard.classList.remove('hidden');
        summaryModelName.textContent = vlmModelInput.value;
        reportTimestamp.textContent = new Date().toLocaleTimeString();
        metricDuration.textContent = `${Math.ceil(state.videoData.duration_seconds)}s`;
        metricFrames.textContent = total;

        let detectedCount = crops.filter(c => c.detected).length;
        let detectionRate = total > 0 ? Math.round((detectedCount / total) * 100) : 0;
        metricDetRate.textContent = `${detectionRate}%`;

        // Use regular style for timeline grid
        timelineGrid.className = 'timeline-grid';

        // Render card frames placeholder
        crops.forEach(crop => {
            const card = document.createElement('div');
            card.className = 'timeline-card';
            card.id = `frame-card-${crop.second}`;
            card.innerHTML = `
                <div class="card-header" style="display: flex; justify-content: space-between; align-items: center; width: 100%;">
                    <span class="card-timestamp">Second ${String(crop.second).padStart(3, '0')}s</span>
                    <div style="display: flex; align-items: center; gap: 8px;">
                        <button class="compare-badge-btn hidden" id="compare-btn-${crop.second}"><i class="fa-solid fa-code-compare"></i> Compare</button>
                        <span class="card-score-badge hidden" id="card-score-${crop.second}">--</span>
                    </div>
                </div>
                <div class="image-container">
                    <img src="data:image/png;base64,${crop.base64_image}" alt="Frame Second ${crop.second}">
                    <div class="card-status-overlay" id="card-status-${crop.second}" style="position: absolute; bottom: 0; left: 0; right: 0; padding: 6px; background: rgba(0, 0, 0, 0.75); font-size: 11px; text-align: center; color: var(--text-muted); z-index: 2;">
                        Queued...
                    </div>
                </div>
                <div class="card-body">
                    <div class="behavior-attributes" id="card-attrs-${crop.second}">
                        <div class="attribute-row"><span class="attr-label">Posture:</span><span class="attr-val" id="attr-posture-${crop.second}">--</span></div>
                        <div class="attribute-row"><span class="attr-label">Gestures:</span><span class="attr-val" id="attr-gestures-${crop.second}">--</span></div>
                        <div class="attribute-row"><span class="attr-label">Expression:</span><span class="attr-val" id="attr-expression-${crop.second}">--</span></div>
                        <div class="attribute-row"><span class="attr-label">Eye Contact:</span><span class="attr-val" id="attr-eye-${crop.second}">--</span></div>
                        <div class="attribute-row"><span class="attr-label">Self-Touch:</span><span class="attr-val" id="attr-selftouch-${crop.second}">--</span></div>
                        <div class="attribute-row"><span class="attr-label">Forward Eng.:</span><span class="attr-val" id="attr-forward-${crop.second}">--</span></div>
                        <div class="attribute-row"><span class="attr-label">Smile Appr.:</span><span class="attr-val" id="attr-smile-${crop.second}">--</span></div>
                        <div class="attribute-row"><span class="attr-label">State:</span><span class="attr-val" id="attr-state-${crop.second}">--</span></div>
                    </div>
                    <div class="card-notes" id="card-suggestion-${crop.second}" style="font-size: 11px; color: var(--text-orange); margin-top: 8px; margin-bottom: 8px; font-style: italic; display: block; -webkit-line-clamp: unset;">
                        Waiting for suggestions...
                    </div>
                    <details style="margin-top: 8px; width: 100%;">
                        <summary style="font-size: 11px; color: var(--text-cyan); cursor: pointer; user-select: none; font-weight: 500;">Show Raw JSON</summary>
                        <pre id="card-json-${crop.second}" style="font-family: var(--font-mono); font-size: 9px; background: rgba(0,0,0,0.3); padding: 8px; border-radius: 4px; overflow-x: auto; max-height: 120px; margin-top: 6px; color: #34D399; white-space: pre-wrap; text-align: left;"></pre>
                    </details>
                </div>
            `;
            card.addEventListener('click', () => {
                seekVideoTo(crop.second);
            });
            timelineGrid.appendChild(card);
        });

        // Loop and run sequential proxy calls
        let finishedCount = 0;
        const transcript = vlmTranscriptInput.value.trim();
        const turns = transcript ? parseTranscript(transcript) : [];
        const onlySpeaking = processOnlySpeakingInput.value === 'yes';

        function checkIsCandidateSpeaking(second) {
            if (turns.length === 0) return true; // default to true if no transcript context is available

            let startSeconds = turns[0].timestampSeconds;
            const customStart = vlmTranscriptStartInput.value.trim();
            const stMatch = timeRegex.exec(customStart);
            if (stMatch) {
                const g1 = stMatch[1];
                const g2 = stMatch[2];
                const g3 = stMatch[3];
                const g4 = stMatch[4];
                const hasAmpm = !!g4;
                const ampm = hasAmpm ? g4.toUpperCase() : "";
                let h = 0, m = 0, s = 0;
                if (g3 !== undefined && g3 !== null) {
                    h = parseInt(g1, 10);
                    m = parseInt(g2, 10);
                    s = parseInt(g3, 10);
                } else {
                    if (hasAmpm) {
                        h = parseInt(g1, 10);
                        m = parseInt(g2, 10);
                        s = 0;
                    } else {
                        h = 0;
                        m = parseInt(g1, 10);
                        s = parseInt(g2, 10);
                    }
                }
                if (hasAmpm) {
                    if (ampm === "PM" && h < 12) {
                        h += 12;
                    } else if (ampm === "AM" && h === 12) {
                        h = 0;
                    }
                }
                startSeconds = h * 3600 + m * 60 + s;
            }

            const targetSeconds = startSeconds + second;
            const activeTurns = getActiveTurns(turns, targetSeconds);
            if (activeTurns.length > 0) {
                const firstSpeaker = turns[0].speaker;
                return activeTurns.some(t => t.speaker !== firstSpeaker);
            }
            return false;
        }

        for (let i = 0; i < total; i++) {
            const crop = crops[i];

            // Update loader info
            processingTitle.textContent = `Analyzing Frames with VLM (${i + 1}/${total})...`;
            processingDesc.textContent = `Extracting body language features from second ${crop.second}...`;
            progressFill.style.width = `${60 + Math.round((i / total) * 35)}%`;

            const cardStatus = document.getElementById(`card-status-${crop.second}`);
            if (cardStatus) cardStatus.textContent = 'Analyzing...';

            if (onlySpeaking && !checkIsCandidateSpeaking(crop.second)) {
                console.log(`[Frame ${crop.second}s] Skipping frame because candidate is not speaking.`);
                const skippedResult = {
                    posture: "Skipped",
                    gestures: "Skipped",
                    expression: "Skipped",
                    eye_contact: "Skipped",
                    self_touch: "Skipped",
                    forward_engagement: "Skipped",
                    smile_appropriateness: "Skipped",
                    overall_state: "Skipped",
                    score: undefined,
                    suggestion: "Skipped (Interviewer Speaking)",
                    skipped: true
                };
                state.analyses[crop.second] = skippedResult;
                updateFrameCardUI(crop.second, skippedResult);

                try {
                    await fetch('/save-frame-result', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            second: crop.second,
                            result: skippedResult
                        })
                    });
                } catch (saveErr) {
                    console.error(`Failed to save skipped frame result for second ${crop.second}:`, saveErr);
                }

                finishedCount++;
                updateOverallMetrics(false);
                continue;
            }

            try {
                const result = await analyzeFrame(crop);
                result.is_speaking = checkIsCandidateSpeaking(crop.second);
                state.analyses[crop.second] = result;

                // Compute coaching advice dynamically based on recent history
                result.suggestion = computeConsecutiveSuggestions(crop.second);

                // Update specific card
                if (result.error) {
                    updateFrameCardUIError(crop.second, result.error);
                } else {
                    updateFrameCardUI(crop.second, result);
                }
                applyTimelineFilter();
            } catch (error) {
                console.error(error);
                const errResult = normalizeAnalysisResult({ error: error.message });
                errResult.is_speaking = checkIsCandidateSpeaking(crop.second);
                state.analyses[crop.second] = errResult;
                updateFrameCardUIError(crop.second, error.message);
                applyTimelineFilter();
            }

            // Save individual frame output as JSON file on server
            try {
                await fetch('/save-frame-result', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        second: crop.second,
                        result: state.analyses[crop.second]
                    })
                });
            } catch (saveErr) {
                console.error(`Failed to save frame result for second ${crop.second}:`, saveErr);
            }

            finishedCount++;
            updateOverallMetrics(false); // interim scoring update
        }

        // Final executive synthesis summary
        progressFill.style.width = "98%";
        processingTitle.textContent = "Compiling Executive Summary...";
        processingDesc.textContent = "Asking VLM to summarize total timeline trends...";

        await generateExecutiveSummary();

        // Complete
        progressFill.style.width = "100%";
        updateOverallMetrics(true); // final scoring update

        // Show download buttons if executive summary was successfully generated
        if (state.executiveSummary) {
            downloadJsonBtn.classList.remove('hidden');
            downloadMdBtn.classList.remove('hidden');
        }
    }

    // Call /proxy-vlm endpoint
    async function analyzeFrame(crop) {
        let baseUrl = vlmUrlInput.value.trim();
        if (baseUrl.endsWith('/')) baseUrl = baseUrl.slice(0, -1);
        const completionsUrl = baseUrl + '/chat/completions';
        const apiKey = vlmKeyInput.value.trim();

        const transcript = vlmTranscriptInput.value.trim();
        let prompt =
            "You are an expert non-verbal communication and behavioral analyst. Analyze this video frame of an interviewee.\n" +
            "You must assess their body language at this specific second along 8 dimensions: Posture, Gestures, Expression, Eye Contact, Self-Touch Frequency, Forward Engagement, Smile Appropriateness, and Overall State.\n\n" +
            "DUAL-ROLE EVALUATION INSTRUCTIONS:\n" +
            "1. If the interviewer is speaking (or if there is no active speech context): Focus entirely on how well the candidate is LISTENING to the interviewer. " +
            "Evaluate their attentiveness, active listening signs (e.g., nodding, engaged learning, steady eye contact), receptiveness, and listening posture.\n" +
            "2. If the candidate is speaking: Focus on their SPEAKING DELIVERY (speaking posture, active illustrative hand gestures, expressiveness, confidence, and delivery presence).\n\n" +
            "GRADING RUBRIC (Score out of 100 for each attribute individually):\n" +
            "- 90-100: Exceptional. Perfect form, completely natural, stable, and highly confident.\n" +
            "- 75-89: Good. Professional form with only minor, occasional inconsistencies.\n" +
            "- 60-74: Fair. Visible tension, slouching, fidgeting, or inconsistent eye contact. Needs correction.\n" +
            "- Below 60: Poor. Major slouch, continuous fidgeting, looking away entirely, or extremely tense facial expression.\n\n" +
            "Be extremely strict and critical. Do not default to middle scores (e.g., 58-62) unless the performance truly warrants exactly that. Grade each category independently based on the visual evidence.\n" +
            "CRITICAL SCORING RULES:\n" +
            "- Score low (below 70) if there are no gestures visible.\n" +
            "- Score low (below 70) if eye contact is not maintained correctly with the camera (be critical of staring or unnatural gaze, or if it is not maintained correctly).\n" +
            "- Score low (below 70) if the smile is not there or if it is not appropriate for an interview.\n" +
            "- Score low (below 70) if the expressions are not professional.\n" +
            "Note on Self-Touch: A higher score is given when the person is NOT touching him/herself. E.g., 90-100 if hands are resting flat or relaxed, below 60 or lower if touching face, hair, neck, nose, shoulders or mouth.\n\n";

        if (transcript) {
            const turns = parseTranscript(transcript);
            let activeContext = "";
            let isUserSpeaking = false;
            if (turns.length > 0) {
                // Log parsed turns once (on the first frame)
                if (crop.second === state.videoData.crops[0]?.second) {
                    console.log('[Transcript] Parsed turns:', turns.length);
                    turns.forEach((t, idx) => {
                        console.log(`  Turn ${idx}: speaker="${t.speaker}" timestamp=${t.timestampStr} (${t.timestampSeconds}s) text="${t.text.substring(0, 60)}..."`);
                    });
                }

                let startSeconds = turns[0].timestampSeconds;
                const customStart = vlmTranscriptStartInput.value.trim();
                const stMatch = timeRegex.exec(customStart);
                if (stMatch) {
                    const g1 = stMatch[1];
                    const g2 = stMatch[2];
                    const g3 = stMatch[3];
                    const g4 = stMatch[4];
                    const hasAmpm = !!g4;
                    const ampm = hasAmpm ? g4.toUpperCase() : "";
                    let h = 0, m = 0, s = 0;
                    if (g3 !== undefined && g3 !== null) {
                        h = parseInt(g1, 10);
                        m = parseInt(g2, 10);
                        s = parseInt(g3, 10);
                    } else {
                        if (hasAmpm) {
                            h = parseInt(g1, 10);
                            m = parseInt(g2, 10);
                            s = 0;
                        } else {
                            h = 0;
                            m = parseInt(g1, 10);
                            s = parseInt(g2, 10);
                        }
                    }
                    if (hasAmpm) {
                        if (ampm === "PM" && h < 12) {
                            h += 12;
                        } else if (ampm === "AM" && h === 12) {
                            h = 0;
                        }
                    }
                    startSeconds = h * 3600 + m * 60 + s;
                }

                const targetSeconds = startSeconds + crop.second;
                const activeTurns = getActiveTurns(turns, targetSeconds);

                // Debug logging for transcript alignment
                console.log(`[Frame ${crop.second}s] startSeconds=${startSeconds}, targetSeconds=${targetSeconds}, activeTurns=${activeTurns.length}`);
                if (activeTurns.length > 0) {
                    activeTurns.forEach(t => {
                        console.log(`  Active turn: speaker="${t.speaker}" at ${t.timestampSeconds}s`);
                    });
                }

                if (activeTurns.length > 0) {
                    activeContext = "Dialogue Context at this second of the interview:\n" +
                        activeTurns.map(t => `- ${t.speaker}: "${t.text}"`).join('\n') + "\n\n";

                    const firstSpeaker = turns[0].speaker;
                    isUserSpeaking = activeTurns.some(t => t.speaker !== firstSpeaker);
                }

                console.log(`[Frame ${crop.second}s] isUserSpeaking=${isUserSpeaking}, mode=${isUserSpeaking ? 'SPEAKING' : 'LISTENING'}`);
            }

            if (activeContext) {
                prompt += activeContext;
            } else {
                prompt +=
                    "Context: To help you align their physical behavior with what they are speaking, here is the full transcript of the interview:\n" +
                    "\"\"\"\n" + transcript + "\n\"\"\"\n\n";
            }
            prompt += "You are analyzing the specific frame at timestamp: Second " + crop.second + "s.\n\n";

            if (activeContext) {
                if (isUserSpeaking) {
                    prompt += "CRITICAL ANALYSIS DIRECTIVE:\nAt this second, the candidate is speaking/responding. Focus on their communication behavior: speaking posture, active hand gestures, facial expressions, eye contact while speaking, and overall delivery confidence.\n\n";
                } else {
                    prompt += "CRITICAL ANALYSIS DIRECTIVE:\nAt this second, the interviewer is speaking and the candidate is listening. Focus entirely on how well the candidate is LISTENING to the interviewer: attentiveness, engagement, nodding, eye contact, receptiveness, and listening posture.\n\n";
                }
            } else {
                prompt += "CRITICAL ANALYSIS DIRECTIVE:\nNo active dialogue context for this exact second. Focus on the candidate's active listening behavior: attentiveness, nodding, posture, eye contact, and receptiveness as a default.\n\n";
            }
        }

        prompt +=
            "Provide the analysis as a clean JSON object with the following fields:\n" +
            "- posture: string (MUST be exactly 1-3 words, e.g. 'slouched forward' or 'straight and engaged')\n" +
            "- posture_score: integer (0 to 100 score, based on the grading rubric)\n" +
            "- gestures: string (MUST be exactly 1-3 words, e.g. 'fidgeting' or 'relaxed hands')\n" +
            "- gestures_score: integer (0 to 100 score, based on the grading rubric)\n" +
            "- expression: string (MUST be exactly 1-3 words, e.g. 'tense frown' or 'natural smile')\n" +
            "- expression_score: integer (0 to 100 score, based on the grading rubric)\n" +
            "- eye_contact: string (MUST be exactly 1-3 words, e.g. 'looking away' or 'steady at camera')\n" +
            "- eye_contact_score: integer (0 to 100 score, based on the grading rubric)\n" +
            "- self_touch: string (MUST be exactly 1-3 words, e.g. 'no self-touch' or 'touching hair')\n" +
            "- self_touch_score: integer (0 to 100 score, higher score if the person is NOT touching him/herself)\n" +
            "- forward_engagement: string (MUST be exactly 1-3 words, e.g. 'leaning forward' or 'leaning back')\n" +
            "- forward_engagement_score: integer (0 to 100 score, based on the grading rubric)\n" +
            "- smile_appropriateness: string (MUST be exactly 1-3 words, e.g. 'natural smile' or 'forced grin')\n" +
            "- smile_appropriateness_score: integer (0 to 100 score, based on the grading rubric)\n" +
            "- overall_state: string (MUST be exactly 1-3 words, e.g. 'anxious' or 'confident')\n" +
            "- overall_state_score: integer (0 to 100 score, based on the grading rubric)\n\n" +
            "CRITICAL LENGTH CONSTRAINTS:\n" +
            "All string values in the JSON (posture, gestures, expression, eye_contact, self_touch, forward_engagement, smile_appropriateness, overall_state) MUST be strictly between 1 and 3 words in length. Do NOT write sentences or explanations in these fields. Keep them extremely short.\n\n" +
            "CRITICAL RULES - SILENT COMPLIANCE REQUIRED:\n" +
            "1. Output ONLY a valid JSON object. Do NOT wrap the JSON in markdown code blocks (do NOT use ```json or ```). The response MUST start exactly with the character '{' and end exactly with the character '}'.\n" +
            "2. Absolutely NO thinking process, explanation, reasoning, preamble, introduction, or postscript. Do NOT output `<think>` or `</think>` tags. The output must contain nothing except the raw JSON object.\n" +
            "3. The output JSON object MUST contain all the fields listed above exactly. Do not output overall score or suggestions.\n" +
            "4. Do not include trailing commas in the JSON object. Ensure the output is a perfectly parseable JSON.\n\n" +
            "JSON Example:\n" +
            "{\n" +
            '  "posture": "straight and engaged",\n' +
            '  "posture_score": 95,\n' +
            '  "gestures": "relaxed hands",\n' +
            '  "gestures_score": 85,\n' +
            '  "expression": "warm smile",\n' +
            '  "expression_score": 90,\n' +
            '  "eye_contact": "steady looking at camera",\n' +
            '  "eye_contact_score": 92,\n' +
            '  "self_touch": "no self-touch",\n' +
            '  "self_touch_score": 95,\n' +
            '  "forward_engagement": "leaning forward",\n' +
            '  "forward_engagement_score": 90,\n' +
            '  "smile_appropriateness": "natural smile",\n' +
            '  "smile_appropriateness_score": 95,\n' +
            '  "overall_state": "confident",\n' +
            '  "overall_state_score": 90\n' +
            "}";

        const payload = {
            model: vlmModelInput.value.trim(),
            messages: [
                {
                    role: "user",
                    content: [
                        { type: "text", text: prompt },
                        { type: "image_url", image_url: { url: `data:image/png;base64,${crop.base64_image}` } }
                    ]
                }
            ],
            temperature: parseFloat(vlmTemperatureInput.value),
            max_tokens: parseInt(vlmTokensInput.value)
        };

        const response = await fetch('/proxy-vlm', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                endpoint_url: completionsUrl,
                api_key: apiKey,
                payload: payload
            })
        });

        if (!response.ok) {
            let errorMsg = 'Inference proxy request failed.';
            try {
                const errData = await response.json();
                if (errData && errData.detail) {
                    errorMsg = errData.detail;
                }
            } catch (e) {
                try {
                    const text = await response.text();
                    if (text) errorMsg = text;
                } catch (t_err) { }
            }
            throw new Error(errorMsg);
        }

        const data = await response.json();
        if (data.status_code !== 200) {
            throw new Error(data.response?.error?.message || typeof data.response === 'string' ? data.response : JSON.stringify(data.response));
        }

        const content = data.response.choices[0].message.content.trim ? data.response.choices[0].message.content.trim() : data.response.choices[0].message.content;

        // Parse JSON safely with best-effort recovery for truncated output
        let cleanText = content.trim();

        // Strip out any <think> tags (closed or unclosed) from reasoning models
        cleanText = cleanText.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, '').trim();

        // Extract block between first { and last }
        const startIdx = cleanText.indexOf('{');
        const endIdx = cleanText.lastIndexOf('}');
        if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
            cleanText = cleanText.substring(startIdx, endIdx + 1);
        } else if (startIdx !== -1 && endIdx === -1) {
            // Truncated output: found { but no closing }
            // Best-effort recovery: try to auto-close the JSON
            console.warn(`[Frame ${crop.second}s] JSON appears truncated (no closing }). Attempting auto-recovery...`);
            cleanText = cleanText.substring(startIdx);
            // Try appending "} to close a potentially open string + object
            const recoveryAttempts = [
                cleanText + '"}',
                cleanText + '}',
                cleanText + '"}]}'
            ];
            for (const attempt of recoveryAttempts) {
                try {
                    const parsed = JSON.parse(attempt);
                    console.log(`[Frame ${crop.second}s] JSON auto-recovery succeeded.`);
                    return normalizeAnalysisResult(parsed);
                } catch (_) { }
            }
        }

        try {
            const parsed = JSON.parse(cleanText);
            return normalizeAnalysisResult(parsed);
        } catch (e) {
            console.error(`[Frame ${crop.second}s] JSON parse failed: ${e.message}`);
            console.error(`[Frame ${crop.second}s] Raw content: ${content.substring(0, 500)}`);
            return normalizeAnalysisResult({
                error: "Failed to parse JSON (output may be truncated by max_tokens): " + e.message,
                raw_response: content
            });
        }
    }

    function normalizeAnalysisResult(data) {
        const normalized = {};
        if (data.error !== undefined) {
            normalized.error = data.error;
            if (data.raw_response !== undefined) {
                normalized.raw_response = data.raw_response;
            }
        }

        // Preserve skipped fields if present
        if (data.skipped !== undefined) {
            normalized.skipped = data.skipped;
        }

        // Normalize descriptions
        const descKeys = ["posture", "gestures", "expression", "eye_contact", "self_touch", "forward_engagement", "smile_appropriateness", "overall_state"];
        descKeys.forEach(k => {
            let val = data[k];
            normalized[k] = (val !== undefined && val !== null) ? String(val).trim() : "";
        });

        // Normalize individual scores
        const scoreKeys = ["posture_score", "gestures_score", "expression_score", "eye_contact_score", "self_touch_score", "forward_engagement_score", "smile_appropriateness_score", "overall_state_score"];
        scoreKeys.forEach(k => {
            let val = data[k];
            let num = parseInt(val, 10);
            normalized[k] = isNaN(num) ? 50 : num;
        });

        // Compute overall score mathematically
        if (normalized.skipped) {
            normalized.score = undefined;
        } else {
            normalized.score = Math.round(
                (normalized.posture_score +
                    normalized.gestures_score +
                    normalized.expression_score +
                    normalized.eye_contact_score +
                    normalized.self_touch_score +
                    normalized.forward_engagement_score +
                    normalized.smile_appropriateness_score +
                    normalized.overall_state_score) / 8
            );
        }

        // Suggestion will be populated by the consecutive-seconds engine
        normalized.suggestion = data.suggestion || "";

        return normalized;
    }

    // Standardized coaching suggestions
    const STANDARD_SUGGESTIONS = {
        posture: "Sit straight and pull your shoulders back to project confidence. Slouching can indicate low energy or lack of engagement.",
        gestures: "Keep your hands resting flat or relaxed on the desk when not speaking to avoid fidgeting. Restless movements indicate nervousness.",
        expression: "Maintain a warm, pleasant facial expression and smile naturally. A flat or tense expression makes you appear unapproachable.",
        eye_contact: "Focus your eyes steadily on the camera. Looking down or away frequently breaks engagement and indicates hesitation.",
        self_touch: "Keep your hands resting flat or relaxed. Avoid touching your face, hair, or neck, as it shows nervousness.",
        forward_engagement: "Lean slightly forward to show interest and engagement. Leaning back too far can make you appear detached or uninterested.",
        smile_appropriateness: "Smile naturally at appropriate times (like greetings or positive moments) to build rapport. Avoid constant or forced smiling."
    };

    function computeConsecutiveSuggestions(second) {
        const currentData = state.analyses[second];
        if (!currentData || currentData.skipped || currentData.error) return "";

        // Get sorted seconds
        const seconds = Object.keys(state.analyses)
            .map(s => parseInt(s, 10))
            .sort((a, b) => a - b);

        // Find position of current second
        const idx = seconds.indexOf(second);
        if (idx === -1) return "";

        // Categories to check
        const categories = [
            { key: 'posture_score', name: 'posture', text: STANDARD_SUGGESTIONS.posture },
            { key: 'gestures_score', name: 'gestures', text: STANDARD_SUGGESTIONS.gestures },
            { key: 'expression_score', name: 'expression', text: STANDARD_SUGGESTIONS.expression },
            { key: 'eye_contact_score', name: 'eye_contact', text: STANDARD_SUGGESTIONS.eye_contact },
            { key: 'self_touch_score', name: 'self_touch', text: STANDARD_SUGGESTIONS.self_touch },
            { key: 'forward_engagement_score', name: 'forward_engagement', text: STANDARD_SUGGESTIONS.forward_engagement },
            { key: 'smile_appropriateness_score', name: 'smile_appropriateness', text: STANDARD_SUGGESTIONS.smile_appropriateness }
        ];

        const activeSuggestions = [];

        categories.forEach(cat => {
            // We check the current frame, and the previous two consecutive processed frames
            if (idx >= 2) {
                const f1 = state.analyses[seconds[idx]];
                const f2 = state.analyses[seconds[idx - 1]];
                const f3 = state.analyses[seconds[idx - 2]];

                const f1Val = f1 ? f1[cat.key] : 100;
                const f2Val = f2 ? f2[cat.key] : 100;
                const f3Val = f3 ? f3[cat.key] : 100;

                const f1Active = f1 && !f1.skipped && !f1.error && f1Val < 70;
                const f2Active = f2 && !f2.skipped && !f2.error && f2Val < 70;
                const f3Active = f3 && !f3.skipped && !f3.error && f3Val < 70;

                if (f1Active && f2Active && f3Active) {
                    activeSuggestions.push(cat.text);
                }
            }
        });

        if (activeSuggestions.length > 0) {
            return activeSuggestions.join("<br><br>");
        }
        return "Confident physical presence maintained.";
    }

    // Update single crop card UI
    function updateFrameCardUI(second, data) {
        const scoreBadge = document.getElementById(`card-score-${second}`);
        const statusOverlay = document.getElementById(`card-status-${second}`);

        if (data.skipped) {
            scoreBadge.textContent = "--";
            scoreBadge.classList.add('hidden');

            statusOverlay.textContent = 'Skipped';
            statusOverlay.className = 'card-status-overlay';
            statusOverlay.style.backgroundColor = 'rgba(156, 163, 175, 0.2)';
            statusOverlay.style.color = 'var(--text-muted)';

            document.getElementById(`attr-posture-${second}`).textContent = 'Skipped';
            document.getElementById(`attr-gestures-${second}`).textContent = 'Skipped';
            document.getElementById(`attr-expression-${second}`).textContent = 'Skipped';
            document.getElementById(`attr-eye-${second}`).textContent = 'Skipped';
            document.getElementById(`attr-selftouch-${second}`).textContent = 'Skipped';
            document.getElementById(`attr-forward-${second}`).textContent = 'Skipped';
            document.getElementById(`attr-smile-${second}`).textContent = 'Skipped';
            document.getElementById(`attr-state-${second}`).textContent = 'Skipped';

            const suggEl = document.getElementById(`card-suggestion-${second}`);
            suggEl.textContent = 'Skipped (Interviewer Speaking)';
            suggEl.style.color = 'var(--text-muted)';

            const jsonEl = document.getElementById(`card-json-${second}`);
            jsonEl.textContent = JSON.stringify(data, null, 2);
            return;
        }

        // Score Badge
        const score = data.score !== undefined ? data.score : 50;
        scoreBadge.textContent = `${score}`;
        scoreBadge.classList.remove('hidden');
        if (score >= 80) {
            scoreBadge.className = 'card-score-badge';
        } else if (score >= 50) {
            scoreBadge.className = 'card-score-badge mid';
        } else {
            scoreBadge.className = 'card-score-badge low';
        }

        statusOverlay.textContent = data.overall_state || 'Analyzed';
        statusOverlay.className = 'card-status-overlay success';
        statusOverlay.style.backgroundColor = 'rgba(52, 211, 153, 0.1)';

        // Populate attributes
        document.getElementById(`attr-posture-${second}`).textContent = data.posture || '--';
        document.getElementById(`attr-gestures-${second}`).textContent = data.gestures || '--';
        document.getElementById(`attr-expression-${second}`).textContent = data.expression || '--';
        document.getElementById(`attr-eye-${second}`).textContent = data.eye_contact || '--';
        document.getElementById(`attr-selftouch-${second}`).textContent = data.self_touch || '--';
        document.getElementById(`attr-forward-${second}`).textContent = data.forward_engagement || '--';
        document.getElementById(`attr-smile-${second}`).textContent = data.smile_appropriateness || '--';
        document.getElementById(`attr-state-${second}`).textContent = data.overall_state || '--';

        // Suggestion
        const suggEl = document.getElementById(`card-suggestion-${second}`);
        if (data.suggestion) {
            suggEl.innerHTML = `<strong>Suggestion:</strong> ${data.suggestion}`;
            suggEl.style.color = 'var(--text-orange)';
        } else {
            suggEl.textContent = 'No suggestion provided.';
            suggEl.style.color = 'var(--text-muted)';
        }

        // Setup Compare Button
        const compareBtn = document.getElementById(`compare-btn-${second}`);
        if (compareBtn && data.suggestion && !data.skipped) {
            compareBtn.classList.remove('hidden');
            const newCompareBtn = compareBtn.cloneNode(true);
            newCompareBtn.classList.remove('hidden');
            compareBtn.parentNode.replaceChild(newCompareBtn, compareBtn);

            newCompareBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const ref = deduceReferenceCategory(data.suggestion, data);
                openComparisonModal(second, ref.category, ref.refImg, data.suggestion);
            });
        } else if (compareBtn) {
            compareBtn.classList.add('hidden');
        }

        // Raw JSON Code block
        const jsonEl = document.getElementById(`card-json-${second}`);
        jsonEl.textContent = JSON.stringify(data, null, 2);
    }

    function updateFrameCardUIError(second, errMsg) {
        const statusOverlay = document.getElementById(`card-status-${second}`);
        statusOverlay.textContent = 'Failed';
        statusOverlay.className = 'card-status-overlay error';
        statusOverlay.style.backgroundColor = 'rgba(248, 113, 113, 0.1)';
        statusOverlay.title = errMsg;

        const suggEl = document.getElementById(`card-suggestion-${second}`);
        suggEl.textContent = `Error: ${errMsg}`;
        suggEl.style.color = 'var(--text-red)';
    }

    // Computes average score and draws donut ring progress
    function updateOverallMetrics(isFinal = false) {
        const keys = Object.keys(state.analyses);
        if (keys.length === 0) return;

        let totalScore = 0;
        let counted = 0;
        keys.forEach(k => {
            const ana = state.analyses[k];
            if (ana && !ana.skipped && !ana.error && ana.score !== undefined && ana.score !== null) {
                totalScore += ana.score;
                counted++;
            }
        });

        const avgScore = counted > 0 ? Math.round(totalScore / counted) : 0;

        if (counted > 0) {
            overallScoreVal.textContent = avgScore;

            // Donut Chart logic: 2 * PI * r (r=50) -> 314 circum
            const dashOffset = 314 - (314 * (avgScore / 100));
            scoreRing.style.strokeDashoffset = dashOffset;

            // Verdict Badge colors
            if (avgScore >= 85) {
                scoreVerdict.className = 'score-badge excellent';
                scoreVerdict.textContent = 'Excellent';
            } else if (avgScore >= 70) {
                scoreVerdict.className = 'score-badge';
                scoreVerdict.textContent = 'Confident';
            } else if (avgScore >= 50) {
                scoreVerdict.className = 'score-badge average';
                scoreVerdict.textContent = 'Average';
            } else {
                scoreVerdict.className = 'score-badge needs-improvement';
                scoreVerdict.textContent = 'Needs Work';
            }
        } else {
            overallScoreVal.textContent = "--";
            scoreRing.style.strokeDashoffset = 314;
            scoreVerdict.className = 'score-badge average';
            scoreVerdict.textContent = 'N/A';
        }

        // Update Chart
        if (state.scoreChart) {
            const labels = [];
            const scores = [];
            keys.sort((a, b) => parseInt(a, 10) - parseInt(b, 10)).forEach(k => {
                const ana = state.analyses[k];
                if (ana && !ana.skipped && !ana.error && ana.score !== undefined && ana.score !== null) {
                    labels.push(`${k}`);
                    scores.push(ana.score);
                }
            });
            state.scoreChart.data.labels = labels;
            state.scoreChart.data.datasets[0].data = scores;
            state.scoreChart.update();
        }
    }

    async function generateExecutiveSummary() {
        const keys = Object.keys(state.analyses).sort((a, b) => a - b);
        if (keys.length === 0) {
            reportBehavioralSummary.textContent = "No behavioral data collected to synthesize.";
            return;
        }

        // Group and compress timeline observations to reduce token count and prevent reasoning truncation
        const categories = [
            { key: 'posture', scoreKey: 'posture_score', name: 'Posture', refImg: 'correct_posture.png' },
            { key: 'gestures', scoreKey: 'gestures_score', name: 'Gestures', refImg: 'correct_gestures.png' },
            { key: 'expression', scoreKey: 'expression_score', name: 'Expression', refImg: 'correct_expression.png' },
            { key: 'eye_contact', scoreKey: 'eye_contact_score', name: 'Eye Contact', refImg: 'correct_eye_contact.png' },
            { key: 'self_touch', scoreKey: 'self_touch_score', name: 'Self-Touch Frequency', refImg: 'correct_self_touch.png' },
            { key: 'forward_engagement', scoreKey: 'forward_engagement_score', name: 'Forward Engagement', refImg: 'correct_forward_engagement.png' },
            { key: 'smile_appropriateness', scoreKey: 'smile_appropriateness_score', name: 'Smile Appropriateness', refImg: 'correct_smile_appropriateness.png' }
        ];

        let timelineText = "";
        let hasAnyData = false;
        const strengthsList = [];
        const weaknessesList = [];

        categories.forEach(cat => {
            let goodSeconds = [];
            let badSeconds = [];
            let totalScore = 0;
            let count = 0;

            keys.forEach(k => {
                const d = state.analyses[k];
                if (d && !d.skipped && !d.error) {
                    const score = d[cat.scoreKey];
                    const desc = d[cat.key];
                    if (score !== undefined) {
                        totalScore += score;
                        count++;
                        hasAnyData = true;
                        if (score >= 80) {
                            goodSeconds.push({ sec: k, desc: desc });
                        } else if (score < 70) {
                            badSeconds.push({ sec: k, desc: desc });
                        }
                    }
                }
            });

            const avg = count > 0 ? Math.round(totalScore / count) : 0;
            if (avg >= 85) {
                strengthsList.push(cat.name);
            } else {
                weaknessesList.push(cat.name);
            }

            timelineText += `### ${cat.name} (Average Score: ${avg}/100)\n`;

            if (goodSeconds.length > 0) {
                const descMap = {};
                goodSeconds.forEach(item => {
                    const cleanDesc = (item.desc || "good").toLowerCase().trim();
                    if (!descMap[cleanDesc]) descMap[cleanDesc] = [];
                    descMap[cleanDesc].push(`${item.sec}s`);
                });
                timelineText += `- Key Strengths: \n`;
                for (const [desc, secs] of Object.entries(descMap)) {
                    timelineText += `  * ${desc} (observed at seconds: ${secs.join(', ')})\n`;
                }
            } else {
                timelineText += `- Key Strengths: None noted.\n`;
            }

            if (badSeconds.length > 0) {
                const descMap = {};
                badSeconds.forEach(item => {
                    const cleanDesc = (item.desc || "needs work").toLowerCase().trim();
                    if (!descMap[cleanDesc]) descMap[cleanDesc] = [];
                    descMap[cleanDesc].push(`${item.sec}s`);
                });
                timelineText += `- Areas to Improve: \n`;
                for (const [desc, secs] of Object.entries(descMap)) {
                    timelineText += `  * ${desc} (observed at seconds: ${secs.join(', ')})\n`;
                }
            } else {
                timelineText += `- Areas to Improve: General stability maintained.\n`;
            }
            timelineText += `\n`;
        });

        if (!hasAnyData) {
            reportBehavioralSummary.textContent = "No speaking frames were detected to synthesize.";
            state.executiveSummary = "No speaking frames were detected to synthesize.";
            return;
        }

        let baseUrl = vlmUrlInput.value.trim();
        if (baseUrl.endsWith('/')) baseUrl = baseUrl.slice(0, -1);
        const completionsUrl = baseUrl + '/chat/completions';
        const apiKey = vlmKeyInput.value.trim();

        const transcript = vlmTranscriptInput.value.trim();

        const strengthsStr = strengthsList.length > 0 ? strengthsList.join(", ") : "None";
        const weaknessesStr = weaknessesList.length > 0 ? weaknessesList.join(", ") : "None";

        let prompt =
            "You are an elite executive communications coach and professional behavioral analyst. " +
            "Below is a second-by-second timeline of an interviewee's non-verbal body language compiled from frame crops. ";

        if (transcript) {
            prompt +=
                "\n\nHere is the full spoken transcript of the interview to help you contextualize what the interviewee was saying during their physical behavior:\n" +
                "\"\"\"\n" + transcript + "\n\"\"\"\n\n";
        }

        prompt +=
            `Based on the average scores, the candidate's metrics have been classified as:\n` +
            `- KEY STRENGTHS (Average Score >= 85): ${strengthsStr}\n` +
            `- AREAS TO IMPROVE (Average Score < 85): ${weaknessesStr}\n\n` +
            "Analyze this timeline holistically and synthesize a highly simplified, user-friendly Executive Behavioral Feedback Report.\n\n" +
            "CRITICAL RULES:\n" +
            "1. Use simple English (around Grade 5 level). Avoid complicated words, jargon, and overly long sentences.\n" +
            "2. Keep it very concise (minimal words). Every point should be straightforward and direct.\n" +
            `3. You MUST place each of the 7 metrics under the correct section based on the classification above:\n` +
            `   - Place these categories under Key Strengths: ${strengthsStr}\n` +
            `   - Place these categories under Areas to Improve: ${weaknessesStr}\n` +
            "4. Both strengths and weaknesses MUST cover their respective classified categories. Do NOT skip any category, and do NOT put a category in the wrong section.\n" +
            "5. LENGTH RULES:\n" +
            "   - For each Strength: Keep it short, maximum 1-2 lines. Briefly describe the positive behavior and cite seconds.\n" +
            "   - For each Weakness: Keep it short, maximum 3-4 lines. Explain the specific weakness observed, cite seconds, and state how to improve it.\n" +
            "6. Under each weakness bullet point, you MUST include the exact Markdown image syntax showing the correct way to improve:\n" +
            "   - For Posture: `  ![Correct Posture](static/reference/correct_posture.png)`\n" +
            "   - For Gestures: `  ![Correct Gestures](static/reference/correct_gestures.png)`\n" +
            "   - For Expression: `  ![Correct Expression](static/reference/correct_expression.png)`\n" +
            "   - For Eye Contact: `  ![Correct Eye Contact](static/reference/correct_eye_contact.png)`\n" +
            "   - For Self-Touch Frequency: `  ![Correct Self-Touch](static/reference/correct_self_touch.png)`\n" +
            "   - For Forward Engagement: `  ![Correct Forward Engagement](static/reference/correct_forward_engagement.png)`\n" +
            "   - For Smile Appropriateness: `  ![Correct Smile Appropriateness](static/reference/correct_smile_appropriateness.png)`\n" +
            "   (Note: Use these exact reference image paths. Group the image under the list item by using two leading spaces before the markdown image syntax!)\n" +
            "7. Absolutely NO thinking process, explanation, reasoning, preamble, introduction, or postscript. Do NOT output `<think>` or `</think>` tags. The response MUST start directly with the heading '## Overall Assessment'.\n\n" +
            "You MUST strictly follow this consistent format in your Markdown report:\n\n" +
            "## Overall Assessment\n" +
            "*   **Executive Summary:** [A simple, high-level 1-2 sentence overview in simple English of overall presence.]\n" +
            "*   **Overall Score:** [Average score calculated from timeline]% - [Verdict: Excellent, Confident, Average, or Needs Work]\n\n" +
            "## Key Strengths\n";

        if (strengthsList.length > 0) {
            strengthsList.forEach(s => {
                prompt += `*   **Strength - ${s}:** [1-2 lines, citing seconds, e.g. Sitting straight and tall shows confidence (Second 12s).]\n`;
            });
        } else {
            prompt += "*   None.\n";
        }

        prompt += "\n## Areas to Improve\n";
        if (weaknessesList.length > 0) {
            weaknessesList.forEach(w => {
                let refFile = "correct_posture.png";
                if (w === "Gestures") refFile = "correct_gestures.png";
                else if (w === "Expression") refFile = "correct_expression.png";
                else if (w === "Eye Contact") refFile = "correct_eye_contact.png";
                else if (w === "Self-Touch Frequency") refFile = "correct_self_touch.png";
                else if (w === "Forward Engagement") refFile = "correct_forward_engagement.png";
                else if (w === "Smile Appropriateness") refFile = "correct_smile_appropriateness.png";

                prompt += `*   **Weakness - ${w}:** [3-4 lines, citing seconds. Explain what the weakness was, why it is an issue, and how to improve it.]\n` +
                    `  ![Correct ${w}](static/reference/${refFile})\n`;
            });
        } else {
            prompt += "*   None.\n";
        }

        prompt += "\nTimeline Data:\n" + timelineText;

        const payload = {
            model: vlmModelInput.value.trim(),
            messages: [
                {
                    role: "user",
                    content: prompt
                }
            ],
            temperature: 0.2,
            max_tokens: parseInt(vlmTokensInput.value) || 8192
        };

        try {
            const response = await fetch('/proxy-vlm-stream', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    endpoint_url: completionsUrl,
                    api_key: apiKey,
                    payload: payload
                })
            });

            if (!response.ok) {
                throw new Error(`HTTP network error: status ${response.status}`);
            }

            const reader = response.body.getReader();
            const decoder = new TextDecoder('utf-8');
            let buffer = '';
            let fullText = '';
            let reasoningText = '';

            reportBehavioralSummary.innerHTML = '<div class="streaming-placeholder" style="color: var(--text-cyan); font-size: 13px;"><i class="fa-solid fa-spinner fa-spin"></i> Initializing stream...</div>';

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;

                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split('\n');
                buffer = lines.pop(); // Save partial line to buffer

                for (const line of lines) {
                    const cleanLine = line.trim();
                    if (!cleanLine) continue;
                    if (cleanLine.startsWith('data: [DONE]')) continue;
                    if (cleanLine.startsWith('data:')) {
                        try {
                            const jsonStr = cleanLine.substring(5).trim();
                            const parsed = JSON.parse(jsonStr);
                            if (parsed.error) {
                                throw new Error(parsed.error + (parsed.detail ? `: ${parsed.detail}` : ''));
                            }
                            const choice = parsed.choices?.[0];
                            if (choice) {
                                const delta = choice.delta;
                                if (delta) {
                                    if (delta.reasoning_content) {
                                        reasoningText += delta.reasoning_content;
                                        reportBehavioralSummary.innerHTML = `
                                            <div class="thinking-container" style="padding: 12px; background: rgba(255,255,255,0.03); border-radius: 6px; border-left: 3px solid var(--text-purple); margin-bottom: 16px;">
                                                <div style="font-size: 11px; text-transform: uppercase; color: var(--text-purple); font-weight: 600; margin-bottom: 6px;">
                                                    <i class="fa-solid fa-brain fa-spin"></i> VLM is thinking...
                                                </div>
                                                <div style="font-family: var(--font-mono); font-size: 11px; color: var(--text-muted); max-height: 150px; overflow-y: auto; white-space: pre-wrap;">${reasoningText}</div>
                                            </div>
                                        `;
                                    } else if (delta.content) {
                                        fullText += delta.content;
                                        let htmlContent = renderMarkdownToHtml(fullText);
                                        if (reasoningText) {
                                            htmlContent = `
                                                <div class="thinking-container" style="padding: 8px 12px; background: rgba(255,255,255,0.02); border-radius: 6px; border-left: 3px solid var(--text-muted); margin-bottom: 16px; font-size: 11px; color: var(--text-muted);">
                                                    <i class="fa-solid fa-circle-check"></i> Thinking process completed.
                                                </div>
                                                ${htmlContent}
                                            `;
                                        }
                                        reportBehavioralSummary.innerHTML = htmlContent;
                                    }
                                }
                            }
                        } catch (parseErr) {
                            // Don't crash on incomplete json parsing from stream
                            if (parseErr.message.startsWith('VLM returned status') || parseErr.message.includes('Error')) {
                                throw parseErr;
                            }
                        }
                    }
                }
            }

            // After stream is finished, set the final executive summary text
            if (!fullText || fullText.trim() === "") {
                throw new Error("VLM completed without returning any summary content. The model might have only generated reasoning/thinking and was truncated.");
            }
            state.executiveSummary = fullText;

        } catch (e) {
            console.error("Failed to generate executive summary:", e);
            state.executiveSummary = "";
            reportBehavioralSummary.textContent = `Failed to compile the executive summary: ${e.message}. Please review the frame cards below for second-by-second analytics.`;
        }
    }

    // Seek utility function for the video player
    function seekVideoTo(second) {
        const videoElement = document.getElementById('interview-video');
        if (videoElement) {
            videoElement.currentTime = second;
            videoElement.play().catch(err => {
                console.log("Auto-play blocked by browser or failed:", err);
            });

            // Highlight player visually
            const videoCard = videoElement.closest('.video-card');
            if (videoCard) {
                videoCard.style.borderColor = 'var(--text-cyan)';
                videoCard.style.boxShadow = '0 0 15px rgba(0, 229, 255, 0.2)';
                setTimeout(() => {
                    videoCard.style.borderColor = '';
                    videoCard.style.boxShadow = '';
                }, 1000);
            }
        }
    }

    // A lightweight Markdown-to-HTML parser to render the report beautifully
    function renderMarkdownToHtml(markdownText) {
        if (!markdownText) return '';

        // Strip out <think> tags (closed or unclosed) from reasoning models to prevent giant text blocks
        markdownText = markdownText.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, '').trim();

        let html = markdownText
            // Escape HTML characters
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')

            // Replace markdown images ![alt](url)
            .replace(/!\[(.*?)\]\((.*?)\)/g, '<div class="reference-image-container"><span class="reference-image-badge"><i class="fa-solid fa-circle-check"></i> CORRECT WAY</span><img src="$2" alt="$1" class="reference-image"></div>')

            // Replace Strengths and Weaknesses with beautiful feedback cards (relaxed regex)
            .replace(/^\s*[\-\*]\s+\*\*Strength\s*[-:]?\s*([^:*]+)[\*:]*\s*(.*)$/gim, (match, category, text) => {
                return `<div class="feedback-card strength-card"><i class="fa-solid fa-circle-check feedback-icon"></i><div class="feedback-content"><span class="feedback-category">STRENGTH: ${category}</span><span class="feedback-text">${text}</span></div></div>`;
            })
            .replace(/^\s*[\-\*]\s+\*\*Weakness\s*[-:]?\s*([^:*]+)[\*:]*\s*(.*)$/gim, (match, category, text) => {
                return `<div class="feedback-card weakness-card"><i class="fa-solid fa-circle-exclamation feedback-icon"></i><div class="feedback-content"><span class="feedback-category">IMPROVEMENT: ${category}</span><span class="feedback-text">${text}</span></div></div>`;
            })

            // Replace "Seconds X & Y" or "Seconds X, Y"
            .replace(/\bSecond(s)?\s+(\d+)\s*(?:&amp;|&|and)\s*(\d+)\b/gi, (match, plural, sec1, sec2) => {
                return `<span class="timestamp-seek-link" data-second="${sec1}">Second ${sec1}</span> &amp; <span class="timestamp-seek-link" data-second="${sec2}">${sec2}</span>`;
            })
            // Replace "Second(s) X"
            .replace(/\bSecond(s)?\s+(\d+)\b/gi, (match, plural, sec) => {
                return `<span class="timestamp-seek-link" data-second="${sec}">${match}</span>`;
            })

            // Replace headers (###, ##, #)
            .replace(/^### (.*$)/gim, '<h3 style="margin-top:16px; margin-bottom:8px; color:var(--text-cyan); font-size:14px; font-weight:600;">$1</h3>')
            .replace(/^## (.*$)/gim, '<h2 style="margin-top:20px; margin-bottom:10px; color:var(--text-purple); font-size:16px; font-weight:700;">$1</h2>')
            .replace(/^# (.*$)/gim, '<h1 style="margin-top:24px; margin-bottom:12px; color:white; font-size:18px; font-weight:700;">$1</h1>')

            // Replace bold (**text**)
            .replace(/\*\*(.*?)\*\*/g, '<strong style="color:white; font-weight:600;">$1</strong>')

            // Replace italic (*text*)
            .replace(/\*(.*?)\*/g, '<em style="color:var(--text-muted); font-style:italic;">$1</em>')

            // Replace bullet points (- or *)
            .replace(/^\s*[\-\*]\s+(.*$)/gim, '<li style="margin-left:16px; margin-bottom:6px; font-size:13px; color:var(--text-muted); list-style-type:disc;">$1</li>')

            // Replace newline characters with br tags
            .replace(/\n/g, '<br>');

        // Wrap groups of <li> in <ul>
        html = html.replace(/(<li.*?>.*?<\/li>)/gim, '<ul style="margin-bottom:12px;">$1</ul>');
        html = html.replace(/<\/ul>\s*<ul style="margin-bottom:12px;">/g, '');

        // Clean up double br tags around headers
        html = html.replace(/(<br>\s*)+<(h[1-3])/g, '<$2');
        html = html.replace(/<\/(h[1-3])>(\s*<br>)+/g, '</$1>');

        // Clean up br tags around divs we introduced
        html = html.replace(/<br>\s*<div/gi, '<div');
        html = html.replace(/<\/div>\s*<br>/gi, '</div>');

        return html;
    }

    // Helper function to parse transcript text with MM:SS, HH:MM, or HH:MM:SS timestamps (with optional AM/PM)
    function parseTranscript(text) {
        if (!text) return [];
        const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 0);
        const turns = [];

        let i = 0;
        while (i < lines.length) {
            if (i + 1 < lines.length && timeRegex.test(lines[i + 1])) {
                const speaker = lines[i];
                const timestampStr = lines[i + 1];
                const match = timeRegex.exec(timestampStr);

                const g1 = match[1];
                const g2 = match[2];
                const g3 = match[3];
                const g4 = match[4];

                const hasAmpm = !!g4;
                const ampm = hasAmpm ? g4.toUpperCase() : "";

                let h = 0, m = 0, s = 0;
                if (g3 !== undefined && g3 !== null) {
                    h = parseInt(g1, 10);
                    m = parseInt(g2, 10);
                    s = parseInt(g3, 10);
                } else {
                    if (hasAmpm) {
                        h = parseInt(g1, 10);
                        m = parseInt(g2, 10);
                        s = 0;
                    } else {
                        h = 0;
                        m = parseInt(g1, 10);
                        s = parseInt(g2, 10);
                    }
                }

                if (hasAmpm) {
                    if (ampm === "PM" && h < 12) {
                        h += 12;
                    } else if (ampm === "AM" && h === 12) {
                        h = 0;
                    }
                }

                const timestampSeconds = h * 3600 + m * 60 + s;

                const textLines = [];
                i += 2;
                while (i < lines.length) {
                    if (i + 1 < lines.length && timeRegex.test(lines[i + 1])) {
                        break;
                    } else {
                        textLines.push(lines[i]);
                        i++;
                    }
                }

                turns.push({
                    speaker: speaker,
                    timestampStr: timestampStr,
                    timestampSeconds: timestampSeconds,
                    text: textLines.join(' ')
                });
            } else {
                i++;
            }
        }

        return turns;
    }

    // Helper to get active turns at a given target clock time (seconds)
    function getActiveTurns(turns, targetSeconds) {
        if (turns.length === 0) return [];

        const sorted = [...turns].sort((a, b) => a.timestampSeconds - b.timestampSeconds);

        let activeTimestamp = null;
        for (let i = 0; i < sorted.length; i++) {
            if (sorted[i].timestampSeconds <= targetSeconds) {
                activeTimestamp = sorted[i].timestampSeconds;
            }
        }

        if (activeTimestamp === null) {
            activeTimestamp = sorted[0].timestampSeconds;
        }

        return sorted.filter(t => t.timestampSeconds === activeTimestamp);
    }
});
