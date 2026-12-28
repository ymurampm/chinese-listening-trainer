/**
 * Main Application Logic for Chinese Dialogue Listening Trainer
 * Supports multi-homework JSON datasets with OptGroup grouping.
 */

document.addEventListener('DOMContentLoaded', () => {
    let allHomeworkSets = [];
    let currentHomeworkSet = null;
    let currentDialogue = null;
    let tts = new DialogueTTSEngine();
    let currentMode = 'listening'; // 'listening' | 'roleplay' | 'quiz'
    let selectedLineIndex = 0;

    // Vocab Note & Keybuffer Tracking
    let currentNoteIndex = 0;
    let currentNoteWord = null;
    let lastGKeyPressTime = 0;
    let numberBuffer = '';
    let numberBufferTimeout = null;
    let isInitialUnplayedState = true;
    let gTimeout = null;

    // DOM Elements
    const dialogueSelect = document.getElementById('dialogue-select');
    const chatContainer = document.getElementById('chat-container');
    const playFullBtn = document.getElementById('btn-play-full');
    const stopBtn = document.getElementById('btn-stop');
    const speedSelect = document.getElementById('speed-select');
    const pinyinToggle = document.getElementById('pinyin-toggle');
    const jaToggle = document.getElementById('ja-toggle');
    const segmentToggle = document.getElementById('segment-toggle');
    const loopToggle = document.getElementById('loop-toggle');
    
    // Mode Buttons
    const modeListeningBtn = document.getElementById('mode-listening');
    const modeRoleplayBtn = document.getElementById('mode-roleplay');
    const modeQuizBtn = document.getElementById('mode-quiz');
    
    // Sub-bars & Panels
    const roleplayBar = document.getElementById('roleplay-bar');
    const roleSelect = document.getElementById('role-select');
    const quizPanel = document.getElementById('quiz-panel');
    const notesDrawer = document.getElementById('notes-drawer');
    const notesContent = document.getElementById('notes-content');
    const closeNotesBtn = document.getElementById('close-notes');

    // Fetch and Load Data
    async function loadData() {
        try {
            const files = [
                './data/homework_20261228.json',
                './data/homework_20261214.json',
                './data/homework_20261207.json',
                './data/homework_20261130.json',
                './data/homework_20261123.json',
                './data/homework_20261109.json',
                './data/homework_20261102.json',
                './data/homework_20261026.json',
                './data/homework_20261019.json',
                './data/homework_20261012.json',
                './data/homework_20261005.json',
                './data/homework_20260928.json',
                './data/homework_20260921.json',
                './data/homework_20260914.json',
                './data/homework_20260907.json',
                './data/hsk3_exam_dialogues.json',
                './data/homework_20260831.json',
                './data/homework_20260824.json',
                './data/homework_20260727.json'
            ];
            const requests = files.map(file => fetch(`${file}?v=${Date.now()}`).then(res => {
                if (!res.ok) throw new Error(`Failed to load ${file}`);
                return res.json();
            }));
            allHomeworkSets = await Promise.all(requests);
            initApp();
        } catch (err) {
            console.error('Failed to load JSON data:', err);
            if (customDropdownLabel) customDropdownLabel.textContent = '⚠️ データ読み込みエラー';
            chatContainer.innerHTML = `<div class="error-msg">データの読み込みに失敗しました (${err.message})</div>`;
        }
    }

    // Custom Glassmorphic Dropdown Controls
    const customDropdownBtn = document.getElementById('custom-dropdown-btn');
    const customDropdownLabel = document.getElementById('custom-dropdown-label');
    const customDropdownMenu = document.getElementById('custom-dropdown-menu');

    function renderCustomDropdown() {
        if (!customDropdownMenu) return;
        let html = '';
        allHomeworkSets.forEach(set => {
            html += `<div class="custom-dropdown-group">📅 ${set.title}</div>`;
            set.dialogues.forEach(d => {
                const isSelected = currentHomeworkSet?.id === set.id && currentDialogue?.id === d.id;
                html += `<div class="custom-dropdown-item ${isSelected ? 'selected' : ''}" data-set-id="${set.id}" data-dialogue-id="${d.id}">
                    ${d.title} [${d.level}]
                </div>`;
            });
        });
        customDropdownMenu.innerHTML = html;

        customDropdownMenu.querySelectorAll('.custom-dropdown-item').forEach(item => {
            item.addEventListener('click', (e) => {
                const setId = e.currentTarget.dataset.setId;
                const dialogueId = e.currentTarget.dataset.dialogueId;
                selectDialogue(setId, dialogueId);
                closeCustomDropdown();
            });
        });
    }

    function toggleCustomDropdown() {
        if (!customDropdownMenu) return;
        if (customDropdownMenu.classList.contains('hidden')) {
            openCustomDropdown();
        } else {
            closeCustomDropdown();
        }
    }

    function openCustomDropdown() {
        if (!customDropdownMenu || !customDropdownBtn) return;
        customDropdownMenu.classList.remove('hidden');
        customDropdownBtn.classList.add('active');
    }

    function closeCustomDropdown() {
        if (!customDropdownMenu || !customDropdownBtn) return;
        customDropdownMenu.classList.add('hidden');
        customDropdownBtn.classList.remove('active');
    }

    document.addEventListener('click', (e) => {
        if (customDropdownBtn && customDropdownMenu) {
            if (!customDropdownBtn.contains(e.target) && !customDropdownMenu.contains(e.target)) {
                closeCustomDropdown();
            }
        }
    });

    if (customDropdownBtn) {
        customDropdownBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleCustomDropdown();
        });
    }

    function initApp() {
        if (!allHomeworkSets.length) return;

        // Set default dialogue to latest (first set, first dialogue)
        const defaultSet = allHomeworkSets[0];
        selectDialogue(defaultSet.id, defaultSet.dialogues[0].id);
        setupEvents();
        setupKeyboardShortcuts();
        setupMobileDock();
        setupDialogueSheet();
        setupTouchGestures();
    }

    function selectDialogue(setId, dialogueId) {
        tts.stop();
        currentHomeworkSet = allHomeworkSets.find(s => s.id === setId) || allHomeworkSets[0];
        currentDialogue = currentHomeworkSet.dialogues.find(d => d.id === dialogueId) || currentHomeworkSet.dialogues[0];
        
        selectedLineIndex = 0;
        currentNoteIndex = 0;
        currentNoteWord = null;
        isInitialUnplayedState = true;

        // Update Label
        if (customDropdownLabel) {
            customDropdownLabel.textContent = `${currentDialogue.title} [${currentDialogue.level}]`;
        }

        // Update Title / Info Header
        document.getElementById('dialogue-header-title').textContent = `${currentDialogue.title} (${currentHomeworkSet.title})`;
        document.getElementById('dialogue-header-topic').textContent = `💡 ${currentDialogue.topic} • ${currentDialogue.level}`;

        // Re-render custom dropdown items state
        renderCustomDropdown();

        // Populate Role Selection Options for Role-Play Mode
        if (currentDialogue.characters) {
            roleSelect.innerHTML = `<option value="">-- あなたが担当する役を選択 --</option>` +
                currentDialogue.characters.map(c => `<option value="${c.id}">${c.avatar} ${c.name}</option>`).join('');
        }

        renderDialogue();
    }

    function renderDialogue() {
        if (!currentDialogue) return;
        chatContainer.innerHTML = '';

        currentDialogue.lines.forEach((line, idx) => {
            const isNarrator = line.speaker === 'narrator';
            const charObj = currentDialogue.characters?.find(c => c.id === line.speaker) || {
                name: isNarrator ? 'ナレーション' : line.speaker,
                avatar: isNarrator ? '📖' : '👤'
            };

            const bubble = document.createElement('div');
            bubble.className = `chat-bubble ${isNarrator ? 'narrator-bubble' : ''} ${line.speaker === 'jieming' ? 'align-right' : 'align-left'}`;
            bubble.dataset.lineIndex = idx;
            bubble.dataset.speaker = line.speaker;

            if (idx === selectedLineIndex) {
                bubble.classList.add('focused-line');
            }

            // Generate Pinyin Ruby HTML
            const rubyContent = PinyinUtils.buildRubyHTML(line.zh, line.pinyin);

            // Highlight vocabulary notes in text
            let formattedContent = rubyContent;
            if (line.notes && line.notes.length > 0) {
                line.notes.forEach(note => {
                    const safeWord = note.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                    const regex = new RegExp(safeWord, 'g');
                    formattedContent = formattedContent.replace(regex, `<span class="vocab-highlight" data-word="${note.word}" data-py="${note.pinyin}" data-meaning="${note.meaning}">${note.word}</span>`);
                });
            }

            bubble.innerHTML = `
                <div class="avatar">${charObj.avatar}</div>
                <div class="bubble-content">
                    <div class="speaker-name">${charObj.name}</div>
                    <div class="text-zh">${formattedContent}</div>
                    <div class="text-ja">${line.ja || ''}</div>
                    ${line.notes && line.notes.length > 0 ? `
                        <div class="vocab-chips">
                            ${line.notes.map(n => `<button class="chip-btn" data-word="${n.word}" data-py="${n.pinyin}" data-meaning="${n.meaning}">💡 ${n.word}</button>`).join('')}
                        </div>
                    ` : ''}
                    <div class="bubble-actions">
                        <button class="btn-line-play" data-index="${idx}">▶️ 発音を聞く</button>
                    </div>
                </div>
            `;

            bubble.addEventListener('click', () => {
                selectLine(idx, false);
            });

            chatContainer.appendChild(bubble);
        });

        // Add Click handlers for Vocab Highlights & Chips
        document.querySelectorAll('.vocab-highlight, .chip-btn').forEach(elem => {
            elem.addEventListener('click', (e) => {
                e.stopPropagation();
                const word = e.currentTarget.dataset.word;
                const py = e.currentTarget.dataset.py;
                const meaning = e.currentTarget.dataset.meaning;
                showNoteDrawer(word, py, meaning);
            });
        });

        // Add Line Play handlers
        document.querySelectorAll('.btn-line-play').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const idx = parseInt(e.currentTarget.dataset.index);
                selectLine(idx, true);
            });
        });

        // Render Exam Quiz Card if present
        if (currentDialogue.exam_quiz) {
            renderExamQuiz(currentDialogue.exam_quiz);
        }
    }

    function renderExamQuiz(quiz) {
        if (!quiz) return;
        const card = document.createElement('div');
        card.className = 'exam-quiz-card';
        card.id = 'exam-quiz-container';
        card.innerHTML = `
            <div class="exam-quiz-header">
                <span class="exam-badge">HSK 3級 実戦問題</span>
                <button id="btn-play-question-audio" class="btn-quiz-audio">🔊 設問音声を聞く</button>
            </div>
            <div class="exam-question-text">
                <strong>問：</strong>${quiz.question}
                <span class="exam-question-ja">（${quiz.question_ja}）</span>
            </div>
            <div class="exam-options-grid">
                ${quiz.options.map(opt => `
                    <button class="exam-option-btn" data-opt-key="${opt.key}">
                        <span class="opt-key-badge">${opt.key}</span>
                        <span class="opt-text">${opt.text}</span>
                        <span class="opt-ja">（${opt.ja}）</span>
                    </button>
                `).join('')}
            </div>
            <div id="exam-quiz-feedback" class="exam-quiz-feedback" style="display: none;"></div>
        `;

        chatContainer.appendChild(card);

        card.querySelector('#btn-play-question-audio').addEventListener('click', () => {
            tts.speakText(quiz.question, 0.95);
        });

        card.querySelectorAll('.exam-option-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const selectedKey = e.currentTarget.dataset.optKey;
                handleExamAnswer(selectedKey, quiz);
            });
        });
    }

    function handleExamAnswer(selectedKey, quiz) {
        const isCorrect = selectedKey === quiz.answer;
        const feedbackEl = document.getElementById('exam-quiz-feedback');
        if (!feedbackEl) return;

        feedbackEl.style.display = 'block';
        feedbackEl.innerHTML = `
            <div style="font-weight:bold; color:${isCorrect ? 'var(--success)' : 'var(--danger)'}; margin-bottom:0.3rem;">
                ${isCorrect ? '✓ 正解！' : '✕ 不正解'}（正解は ${quiz.answer}）
            </div>
            <div>${quiz.explanation}</div>
        `;

        document.querySelectorAll('.exam-option-btn').forEach(btn => {
            const key = btn.dataset.optKey;
            if (key === quiz.answer) {
                btn.classList.add('correct');
            } else if (key === selectedKey && !isCorrect) {
                btn.classList.add('incorrect');
            }
        });

        if (isCorrect) {
            tts.speakText('回答正确！', 1.0);
        } else {
            tts.speakText('回答错误，请看解析。', 1.0);
        }
    }

    let isBroadcasting = false;
    function startExamBroadcast() {
        if (!currentDialogue) return;
        const broadcastBtn = document.getElementById('btn-exam-broadcast');
        if (isBroadcasting) {
            tts.stop();
            isBroadcasting = false;
            if (broadcastBtn) broadcastBtn.classList.remove('broadcasting');
            return;
        }

        isBroadcasting = true;
        if (broadcastBtn) broadcastBtn.classList.add('broadcasting');

        chatContainer.classList.add('blind-mode');
        tts.playFullDialogue(currentDialogue, 0, () => {
            if (!isBroadcasting) return;

            const notice = document.createElement('div');
            notice.className = 'quiz-feedback';
            notice.style.margin = '1rem auto';
            notice.style.textAlign = 'center';
            notice.innerHTML = '🔔 第1回目終了。3秒後に第2回目（精聴）を開始します...';
            chatContainer.appendChild(notice);

            setTimeout(() => {
                notice.remove();
                if (!isBroadcasting) return;
                chatContainer.classList.remove('blind-mode');
                tts.playFullDialogue(currentDialogue, 0, () => {
                    isBroadcasting = false;
                    if (broadcastBtn) broadcastBtn.classList.remove('broadcasting');
                    if (currentDialogue.exam_quiz) {
                        setTimeout(() => {
                            tts.speakText(currentDialogue.exam_quiz.question, 0.95);
                        }, 1000);
                    }
                });
            }, 3000);
        });
    }

    function selectLine(idx, autoPlay = true) {
        if (!currentDialogue || idx < 0 || idx >= currentDialogue.lines.length) return;
        selectedLineIndex = idx;
        currentNoteIndex = 0; // Reset note cycle index for new line

        document.querySelectorAll('.chat-bubble').forEach((b, i) => {
            if (i === idx) {
                b.classList.add('focused-line');
                b.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            } else {
                b.classList.remove('focused-line');
            }
        });

        if (autoPlay) {
            isInitialUnplayedState = false;
            highlightActiveLine(idx);
            tts.playLine(currentDialogue, idx);
        }
    }

    function highlightActiveLine(idx) {
        selectedLineIndex = idx;
        document.querySelectorAll('.chat-bubble').forEach((b, i) => {
            if (i === idx) {
                b.classList.add('playing');
                b.classList.add('focused-line');
                b.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            } else {
                b.classList.remove('playing');
                b.classList.remove('focused-line');
            }
        });
    }

    function playNTimesRepeat(lineIndex, count) {
        tts.stop();
        let currentRepeat = 1;

        const playStep = () => {
            highlightActiveLine(lineIndex);
            showRepeatBadge(lineIndex, currentRepeat, count);
            tts.playLine(currentDialogue, lineIndex, () => {
                if (currentRepeat < count) {
                    currentRepeat++;
                    setTimeout(playStep, 600);
                } else {
                    removeRepeatBadge(lineIndex);
                }
            });
        };

        playStep();
    }

    function showRepeatBadge(lineIndex, current, total) {
        removeRepeatBadge(lineIndex);
        const bubble = document.querySelector(`.chat-bubble[data-line-index="${lineIndex}"] .bubble-content`);
        if (bubble) {
            const badge = document.createElement('div');
            badge.className = 'repeat-count-badge';
            badge.id = `repeat-badge-${lineIndex}`;
            badge.innerHTML = `🔁 リピート中 (${current}/${total}回目)`;
            bubble.appendChild(badge);
        }
    }

    function removeRepeatBadge(lineIndex) {
        const badge = document.getElementById(`repeat-badge-${lineIndex}`);
        if (badge) badge.remove();
    }

    // G-Mode: Pinyin Bombardment (0.7x -> 0.85x -> 1.0x 3-shot repeat with Tip card)
    function playGBombardment(lineIndex) {
        tts.stop();
        const line = currentDialogue?.lines[lineIndex];
        if (!line) return;

        highlightActiveLine(lineIndex);

        if (line.tip) {
            showGTipCard(lineIndex, line.tip);
        }

        const speeds = [0.7, 0.85, 1.0];
        let step = 0;

        const playStep = () => {
            if (step >= speeds.length) {
                removeGBadge(lineIndex);
                return;
            }
            const rate = speeds[step];
            showGBadge(lineIndex, step + 1, speeds.length, rate);

            tts.speakText(line.zh, rate, () => {
                step++;
                if (step < speeds.length) {
                    setTimeout(playStep, 350);
                } else {
                    removeGBadge(lineIndex);
                }
            });
        };

        playStep();
    }

    function showGTipCard(lineIndex, tipText) {
        removeGTipCard(lineIndex);
        const bubble = document.querySelector(`.chat-bubble[data-line-index="${lineIndex}"] .bubble-content`);
        if (bubble) {
            const card = document.createElement('div');
            card.className = 'g-tip-card';
            card.id = `g-tip-card-${lineIndex}`;
            card.innerHTML = `
                <div class="g-tip-header">⚠️ 天敵ピンイン解説</div>
                <div class="g-tip-text">${tipText}</div>
            `;
            bubble.appendChild(card);
        }
    }

    function removeGTipCard(lineIndex) {
        const card = document.getElementById(`g-tip-card-${lineIndex}`);
        if (card) card.remove();
    }

    function showGBadge(lineIndex, current, total, rate) {
        removeGBadge(lineIndex);
        const bubble = document.querySelector(`.chat-bubble[data-line-index="${lineIndex}"] .bubble-content`);
        if (bubble) {
            const badge = document.createElement('div');
            badge.className = 'g-mode-badge';
            badge.id = `g-mode-badge-${lineIndex}`;
            badge.innerHTML = `💣 ピンイン爆撃再生 (${current}/${total}: ${rate}x)`;
            bubble.appendChild(badge);
        }
    }

    function removeGBadge(lineIndex) {
        const badge = document.getElementById(`g-mode-badge-${lineIndex}`);
        if (badge) badge.remove();
    }

    // F-Mode: Segmented Pause Playback
    function playFSegmented(lineIndex) {
        tts.stop();
        const line = currentDialogue?.lines[lineIndex];
        if (!line) return;

        highlightActiveLine(lineIndex);
        const segs = line.segments && line.segments.length > 0 ? line.segments : [line.zh];
        tts.playSegmentsSequentially(segs, () => {
            document.querySelectorAll('.chat-bubble').forEach(b => b.classList.remove('playing'));
        });
    }

    function showNoteDrawer(word, py, meaning, currentIdx = 1, totalCount = 1) {
        currentNoteWord = word;
        notesContent.innerHTML = `
            <div class="note-card">
                ${totalCount > 1 ? `<div class="note-badge">単語解説 (${currentIdx}/${totalCount}) [Nキーで次へ]</div>` : ''}
                <h3 class="note-word">${word}</h3>
                <div class="note-pinyin">【${py}】</div>
                <p class="note-meaning">${meaning}</p>
                <div class="note-audio-btn">
                    <button id="btn-play-vocab">🔊 発音を聞く (M)</button>
                </div>
            </div>
        `;
        notesDrawer.classList.add('open');

        document.getElementById('btn-play-vocab').addEventListener('click', () => {
            playCurrentVocabAudio();
        });
    }

    function playCurrentVocabAudio() {
        if (currentNoteWord) {
            tts.speakText(currentNoteWord, 0.85);
        }
    }

    function setupEvents() {
        // Controls
        playFullBtn.addEventListener('click', () => {
            highlightActiveLine(0);
            updateDockFullState(true);
            tts.playFullDialogue(currentDialogue, 0, () => {
                updateDockFullState(false);
            });
        });

        stopBtn.addEventListener('click', () => {
            tts.stop();
            updateDockFullState(false);
            document.querySelectorAll('.chat-bubble').forEach(b => b.classList.remove('playing'));
        });

        speedSelect.addEventListener('change', (e) => {
            tts.setRate(e.target.value);
        });

        pinyinToggle.addEventListener('change', (e) => {
            PinyinUtils.setMode(e.target.value);
        });

        jaToggle.addEventListener('change', (e) => {
            if (e.target.checked) {
                chatContainer.classList.remove('hide-ja');
            } else {
                chatContainer.classList.add('hide-ja');
            }
        });

        segmentToggle.addEventListener('change', (e) => {
            tts.setSegmentMode(e.target.checked);
        });

        loopToggle.addEventListener('change', (e) => {
            tts.setLoopSingleLine(e.target.checked);
        });

        closeNotesBtn.addEventListener('click', () => {
            notesDrawer.classList.remove('open');
            currentNoteWord = null;
        });

        // Mode Switching
        modeListeningBtn.addEventListener('click', () => setMode('listening'));
        modeRoleplayBtn.addEventListener('click', () => setMode('roleplay'));
        modeQuizBtn.addEventListener('click', () => setMode('quiz'));

        roleSelect.addEventListener('change', (e) => {
            tts.setUserRole(e.target.value);
            updateRoleplayVisibility(e.target.value);
        });

        const examBroadcastBtn = document.getElementById('btn-exam-broadcast');
        if (examBroadcastBtn) {
            examBroadcastBtn.addEventListener('click', startExamBroadcast);
        }

        // Shortcut Help Modal Toggle
        const openHelpBtn = document.getElementById('btn-open-help');
        const helpModal = document.getElementById('help-modal');
        const closeHelpBtn = document.getElementById('close-help');

        if (openHelpBtn && helpModal) {
            openHelpBtn.addEventListener('click', () => helpModal.classList.remove('hidden'));
            closeHelpBtn.addEventListener('click', () => helpModal.classList.add('hidden'));
        }

        // TTS Callbacks
        tts.onLineStart = (idx, line) => {
            highlightActiveLine(idx);
        };

        tts.onRoleTurn = (idx, line, onDone) => {
            highlightActiveLine(idx);
            const bubble = document.querySelector(`.chat-bubble[data-line-index="${idx}"]`);
            if (bubble) {
                bubble.classList.add('user-turn');
                let prompt = bubble.querySelector('.user-turn-prompt');
                if (!prompt) {
                    prompt = document.createElement('div');
                    prompt.className = 'user-turn-prompt';
                    prompt.innerHTML = `🗣️ <strong>あなたの番です！</strong> セリフを発音してください <button class="btn-skip-turn">次へ (J) ▶</button>`;
                    bubble.appendChild(prompt);
                }
                
                const skipBtn = bubble.querySelector('.btn-skip-turn');
                skipBtn.onclick = () => {
                    bubble.classList.remove('user-turn');
                    if (prompt) prompt.remove();
                    if (onDone) onDone();
                };
            }
        };

        tts.onFinish = () => {
            updateDockFullState(false);
            document.querySelectorAll('.chat-bubble').forEach(b => b.classList.remove('playing'));
        };
    }

    /**
     * Keyboard Shortcut Listener (Vim & Learning Enhancements)
     */
    function setupKeyboardShortcuts() {
        document.addEventListener('keydown', (e) => {
            // Ignore shortcuts if user is typing in an input/select field
            const targetTag = e.target.tagName.toUpperCase();
            if (targetTag === 'INPUT' || targetTag === 'TEXTAREA' || targetTag === 'SELECT') {
                return;
            }

            const key = e.key;
            const lowerKey = key.toLowerCase();

            // Handle Number Buffer Prefix for N-Repeat (e.g. 3r)
            if (/^[1-9]$/.test(key)) {
                numberBuffer += key;
                if (numberBufferTimeout) clearTimeout(numberBufferTimeout);
                numberBufferTimeout = setTimeout(() => { numberBuffer = ''; }, 1500);
                return;
            }

            // Exam Option answering: A / B / C
            if (currentDialogue && currentDialogue.exam_quiz && document.getElementById('exam-quiz-container')) {
                if (lowerKey === 'a') {
                    e.preventDefault();
                    handleExamAnswer('A', currentDialogue.exam_quiz);
                    return;
                } else if (lowerKey === 'b') {
                    e.preventDefault();
                    handleExamAnswer('B', currentDialogue.exam_quiz);
                    return;
                } else if (lowerKey === 'c') {
                    e.preventDefault();
                    handleExamAnswer('C', currentDialogue.exam_quiz);
                    return;
                }
            }

            // G / gg / F : G-Mode Bombardment, Jump to Top/Bottom, F-Mode Segmented
            if (key === 'G') { // Shift + g -> Jump to Last Line
                e.preventDefault();
                selectLine(currentDialogue.lines.length - 1, true);
                return;
            } else if (lowerKey === 'g') {
                e.preventDefault();
                const now = Date.now();
                if (now - lastGKeyPressTime < 400) { // Double 'g' (gg) -> Jump to Top
                    if (gTimeout) clearTimeout(gTimeout);
                    selectLine(0, true);
                    lastGKeyPressTime = 0;
                    return;
                }
                lastGKeyPressTime = now;
                gTimeout = setTimeout(() => {
                    playGBombardment(selectedLineIndex);
                }, 420);
            }
            // F : Segmented Pause Playback (お助け区切り再生)
            else if (lowerKey === 'f') {
                e.preventDefault();
                playFSegmented(selectedLineIndex);
            }

            // P or Space: Play/Pause current line or full dialogue
            if (lowerKey === 'p' || e.code === 'Space') {
                e.preventDefault();
                if (e.shiftKey) { // Shift + P -> Play full dialogue
                    highlightActiveLine(0);
                    tts.playFullDialogue(currentDialogue, 0);
                } else if (tts.isPlaying) {
                    tts.stop();
                    document.querySelectorAll('.chat-bubble').forEach(b => b.classList.remove('playing'));
                } else {
                    selectLine(selectedLineIndex, true);
                }
            }
            // J: Next Sentence (First press on page load plays 1st sentence)
            else if (lowerKey === 'j') {
                e.preventDefault();
                if (isInitialUnplayedState) {
                    isInitialUnplayedState = false;
                    selectLine(0, true);
                } else if (selectedLineIndex < currentDialogue.lines.length - 1) {
                    selectLine(selectedLineIndex + 1, true);
                }
            }
            // K: Previous Sentence
            else if (lowerKey === 'k') {
                e.preventDefault();
                if (isInitialUnplayedState) {
                    isInitialUnplayedState = false;
                    selectLine(0, true);
                } else if (selectedLineIndex > 0) {
                    selectLine(selectedLineIndex - 1, true);
                }
            }
            // R or . : Repeat Sentence (Support number prefix e.g. 3r)
            else if (lowerKey === 'r' || key === '.') {
                e.preventDefault();
                const count = numberBuffer ? parseInt(numberBuffer) : 1;
                numberBuffer = '';
                if (count > 1) {
                    playNTimesRepeat(selectedLineIndex, count);
                } else {
                    selectLine(selectedLineIndex, true);
                }
            }
            // W : Jump to Next Vocabulary Word & Pronounce
            else if (lowerKey === 'w') {
                e.preventDefault();
                const currentLine = currentDialogue.lines[selectedLineIndex];
                if (currentLine && currentLine.notes && currentLine.notes.length > 0) {
                    if (!notesDrawer.classList.contains('open')) {
                        currentNoteIndex = 0;
                        const n = currentLine.notes[0];
                        showNoteDrawer(n.word, n.pinyin, n.meaning, 1, currentLine.notes.length);
                        playCurrentVocabAudio();
                    } else {
                        currentNoteIndex = (currentNoteIndex + 1) % currentLine.notes.length;
                        const n = currentLine.notes[currentNoteIndex];
                        showNoteDrawer(n.word, n.pinyin, n.meaning, currentNoteIndex + 1, currentLine.notes.length);
                        playCurrentVocabAudio();
                    }
                } else {
                    // Jump to next line with notes
                    for (let i = selectedLineIndex + 1; i < currentDialogue.lines.length; i++) {
                        if (currentDialogue.lines[i].notes && currentDialogue.lines[i].notes.length > 0) {
                            selectLine(i, false);
                            const n = currentDialogue.lines[i].notes[0];
                            showNoteDrawer(n.word, n.pinyin, n.meaning, 1, currentDialogue.lines[i].notes.length);
                            playCurrentVocabAudio();
                            break;
                        }
                    }
                }
            }
            // B : Toggle Blind / Masking Mode
            else if (lowerKey === 'b') {
                e.preventDefault();
                chatContainer.classList.toggle('blind-mode');
            }
            // S or Escape: Stop Audio
            else if (lowerKey === 's' || e.key === 'Escape') {
                e.preventDefault();
                tts.stop();
                document.querySelectorAll('.chat-bubble').forEach(b => b.classList.remove('playing'));
            }
            // Y: Toggle Pinyin Mode (Always -> Hover -> Hidden -> Always)
            else if (lowerKey === 'y') {
                e.preventDefault();
                const modes = ['always', 'hover', 'hidden'];
                const nextMode = modes[(modes.indexOf(pinyinToggle.value) + 1) % modes.length];
                pinyinToggle.value = nextMode;
                PinyinUtils.setMode(nextMode);
            }
            // T or Z: Toggle Japanese Translation
            else if (lowerKey === 't' || lowerKey === 'z') {
                e.preventDefault();
                jaToggle.checked = !jaToggle.checked;
                if (jaToggle.checked) {
                    chatContainer.classList.remove('hide-ja');
                } else {
                    chatContainer.classList.add('hide-ja');
                }
            }
            // < or [ : Slower speed
            else if (key === '<' || key === '[') {
                e.preventDefault();
                const rates = ['0.4', '0.5', '0.6', '0.7', '0.85', '1.0', '1.2'];
                const idx = Math.max(0, rates.indexOf(speedSelect.value) - 1);
                speedSelect.value = rates[idx];
                tts.setRate(rates[idx]);
            }
            // > or ] : Faster speed
            else if (key === '>' || key === ']') {
                e.preventDefault();
                const rates = ['0.4', '0.5', '0.6', '0.7', '0.85', '1.0', '1.2'];
                const idx = Math.min(rates.length - 1, rates.indexOf(speedSelect.value) + 1);
                speedSelect.value = rates[idx];
                tts.setRate(rates[idx]);
            }
            // N: Cycle through Vocab Notes for current line
            else if (lowerKey === 'n') {
                e.preventDefault();
                const currentLine = currentDialogue.lines[selectedLineIndex];
                if (currentLine && currentLine.notes && currentLine.notes.length > 0) {
                    if (!notesDrawer.classList.contains('open')) {
                        currentNoteIndex = 0;
                        const n = currentLine.notes[0];
                        showNoteDrawer(n.word, n.pinyin, n.meaning, 1, currentLine.notes.length);
                    } else {
                        currentNoteIndex = (currentNoteIndex + 1) % currentLine.notes.length;
                        const n = currentLine.notes[currentNoteIndex];
                        showNoteDrawer(n.word, n.pinyin, n.meaning, currentNoteIndex + 1, currentLine.notes.length);
                    }
                } else {
                    notesDrawer.classList.toggle('open');
                }
            }
            // M: Pronounce current vocabulary word
            else if (lowerKey === 'm') {
                e.preventDefault();
                if (currentNoteWord) {
                    playCurrentVocabAudio();
                } else {
                    const currentLine = currentDialogue.lines[selectedLineIndex];
                    if (currentLine && currentLine.notes && currentLine.notes.length > 0) {
                        const n = currentLine.notes[0];
                        showNoteDrawer(n.word, n.pinyin, n.meaning, 1, currentLine.notes.length);
                        playCurrentVocabAudio();
                    }
                }
            }
            // 1, 2, 3: Learning Modes
            else if (key === '1') {
                setMode('listening');
            } else if (key === '2') {
                setMode('roleplay');
            } else if (key === '3') {
                setMode('quiz');
            }
        });
    }

    function setMode(mode) {
        currentMode = mode;
        [modeListeningBtn, modeRoleplayBtn, modeQuizBtn].forEach(btn => btn.classList.remove('active'));

        if (mode === 'listening') {
            modeListeningBtn.classList.add('active');
            roleplayBar.classList.add('hidden');
            quizPanel.classList.add('hidden');
            chatContainer.classList.remove('quiz-mode-active');
            tts.setUserRole(null);
            renderDialogue();
        } else if (mode === 'roleplay') {
            modeRoleplayBtn.classList.add('active');
            roleplayBar.classList.remove('hidden');
            quizPanel.classList.add('hidden');
            chatContainer.classList.remove('quiz-mode-active');
            renderDialogue();
        } else if (mode === 'quiz') {
            modeQuizBtn.classList.add('active');
            roleplayBar.classList.add('hidden');
            quizPanel.classList.remove('hidden');
            chatContainer.classList.add('quiz-mode-active');
            startQuizMode();
        }
    }

    function updateRoleplayVisibility(userRoleId) {
        document.querySelectorAll('.chat-bubble').forEach(bubble => {
            if (bubble.dataset.speaker === userRoleId) {
                bubble.classList.add('user-role-bubble');
            } else {
                bubble.classList.remove('user-role-bubble');
            }
        });
    }

    // Quiz Mode Logic
    let quizScore = 0;
    let quizIndex = 0;
    let quizLines = [];

    function startQuizMode() {
        if (!currentDialogue) return;
        quizLines = currentDialogue.lines.filter(l => l.speaker !== 'narrator');
        quizIndex = 0;
        quizScore = 0;
        renderQuizQuestion();
    }

    function renderQuizQuestion() {
        if (quizIndex >= quizLines.length) {
            quizPanel.innerHTML = `
                <div class="quiz-complete">
                    🎉 <strong>クイズ完了！</strong><br>
                    正解率: ${quizScore} / ${quizLines.length}<br>
                    <button id="btn-restart-quiz">もう一度チャレンジ</button>
                </div>
            `;
            document.getElementById('btn-restart-quiz').addEventListener('click', startQuizMode);
            return;
        }

        const line = quizLines[quizIndex];
        const charObj = currentDialogue.characters?.find(c => c.id === line.speaker) || { avatar: '👤', name: line.speaker };

        quizPanel.innerHTML = `
            <div class="quiz-card">
                <div class="quiz-progress">問題 ${quizIndex + 1} / ${quizLines.length}</div>
                <div class="quiz-speaker">${charObj.avatar} ${charObj.name}</div>
                <div class="quiz-audio-box">
                    <button id="btn-quiz-audio" class="btn-primary">🔊 音声を聞く</button>
                </div>
                <div class="quiz-question">【日本語訳】${line.ja}</div>
                <div class="quiz-input-box">
                    <input type="text" id="quiz-user-input" placeholder="聞き取ったピンインまたは中国語を入力..." autocomplete="off">
                    <button id="btn-quiz-submit">判定</button>
                </div>
                <div id="quiz-feedback" class="quiz-feedback hidden"></div>
            </div>
        `;

        document.getElementById('btn-quiz-audio').addEventListener('click', () => {
            tts.speakText(line.zh, 0.85);
        });

        const submitBtn = document.getElementById('btn-quiz-submit');
        const inputElem = document.getElementById('quiz-user-input');
        const feedbackElem = document.getElementById('quiz-feedback');

        const checkAnswer = () => {
            const val = inputElem.value.trim().toLowerCase();
            const targetZh = line.zh.replace(/[^\u4e00-\u9fa5]/g, '');
            const targetPy = line.pinyin.toLowerCase().replace(/[^\w]/g, '');
            const userClean = val.replace(/[^\w\u4e00-\u9fa5]/g, '');

            feedbackElem.classList.remove('hidden');

            if (userClean === targetZh || userClean === targetPy || (userClean.length > 2 && (targetZh.includes(userClean) || targetPy.includes(userClean)))) {
                quizScore++;
                feedbackElem.className = 'quiz-feedback correct';
                feedbackElem.innerHTML = `正解！👏<br>中国語: <strong>${line.zh}</strong><br>ピンイン: <i>${line.pinyin}</i>`;
            } else {
                feedbackElem.className = 'quiz-feedback incorrect';
                feedbackElem.innerHTML = `惜しい！<br>正解: <strong>${line.zh}</strong><br>ピンイン: <i>${line.pinyin}</i>`;
            }

            setTimeout(() => {
                quizIndex++;
                renderQuizQuestion();
            }, 2500);
        };

        submitBtn.addEventListener('click', checkAnswer);
        inputElem.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') checkAnswer();
        });
    }

    // =========================================================================
    // Mobile iPhone 15 Plus Ergonomics: Bottom Dock & Dialogue Bottom Sheet
    // =========================================================================

    let isMobileFullPlaying = false;

    function setupMobileDock() {
        const dockDialogues = document.getElementById('dock-btn-dialogues');
        const dockPrev = document.getElementById('dock-btn-prev');
        const dockReplay = document.getElementById('dock-btn-replay');
        const dockPlayFull = document.getElementById('dock-btn-play-full');
        const dockNext = document.getElementById('dock-btn-next');

        if (dockDialogues) {
            dockDialogues.addEventListener('click', () => {
                openDialogueSheet();
            });
        }

        if (dockPrev) {
            dockPrev.addEventListener('click', () => {
                if (!currentDialogue) return;
                if (selectedLineIndex > 0) {
                    selectLine(selectedLineIndex - 1, true);
                } else {
                    selectLine(0, true);
                }
            });
        }

        if (dockReplay) {
            dockReplay.addEventListener('click', () => {
                if (!currentDialogue) return;
                selectLine(selectedLineIndex, true);
            });
        }

        if (dockPlayFull) {
            dockPlayFull.addEventListener('click', () => {
                if (!currentDialogue) return;
                if (isMobileFullPlaying) {
                    tts.stop();
                    updateDockFullState(false);
                } else {
                    updateDockFullState(true);
                    highlightActiveLine(selectedLineIndex || 0);
                    tts.playFullDialogue(currentDialogue, selectedLineIndex || 0, () => {
                        updateDockFullState(false);
                    });
                }
            });
        }

        if (dockNext) {
            dockNext.addEventListener('click', () => {
                if (!currentDialogue) return;
                if (selectedLineIndex < currentDialogue.lines.length - 1) {
                    selectLine(selectedLineIndex + 1, true);
                } else {
                    selectLine(0, true);
                }
            });
        }
    }

    function updateDockFullState(playing) {
        isMobileFullPlaying = playing;
        const icon = document.getElementById('dock-icon-full');
        const label = document.getElementById('dock-label-full');
        const btn = document.getElementById('dock-btn-play-full');
        if (icon && label && btn) {
            if (playing) {
                icon.textContent = '⏹️';
                label.textContent = '停止';
                btn.classList.add('playing');
            } else {
                icon.textContent = '▶️';
                label.textContent = '全体';
                btn.classList.remove('playing');
            }
        }
    }

    function setupDialogueSheet() {
        const sheetClose = document.getElementById('sheet-close-btn');
        const sheetBackdrop = document.getElementById('dialogue-sheet-backdrop');

        if (sheetClose) sheetClose.addEventListener('click', closeDialogueSheet);
        if (sheetBackdrop) sheetBackdrop.addEventListener('click', closeDialogueSheet);

        // Quick Settings Pills
        const pillPinyin = document.getElementById('sheet-toggle-pinyin');
        const valPinyin = document.getElementById('sheet-val-pinyin');
        const pinyinModes = ['always', 'hover', 'hidden'];
        const pinyinLabels = { 'always': '常時', 'hover': 'タップ時', 'hidden': '非表示' };

        if (pillPinyin && valPinyin) {
            pillPinyin.addEventListener('click', () => {
                const currentMode = pinyinToggle.value;
                const nextIdx = (pinyinModes.indexOf(currentMode) + 1) % pinyinModes.length;
                const nextMode = pinyinModes[nextIdx];
                pinyinToggle.value = nextMode;
                PinyinUtils.setMode(nextMode);
                valPinyin.textContent = pinyinLabels[nextMode];
                pillPinyin.classList.toggle('active', nextMode !== 'hidden');
            });
        }

        const pillJa = document.getElementById('sheet-toggle-ja');
        const valJa = document.getElementById('sheet-val-ja');
        if (pillJa && valJa) {
            pillJa.addEventListener('click', () => {
                jaToggle.checked = !jaToggle.checked;
                if (jaToggle.checked) {
                    chatContainer.classList.remove('hide-ja');
                    valJa.textContent = 'ON';
                    pillJa.classList.add('active');
                } else {
                    chatContainer.classList.add('hide-ja');
                    valJa.textContent = 'OFF';
                    pillJa.classList.remove('active');
                }
            });
        }

        const pillSpeed = document.getElementById('sheet-toggle-speed');
        const valSpeed = document.getElementById('sheet-val-speed');
        const speeds = ['0.7', '0.85', '1.0', '0.5'];
        if (pillSpeed && valSpeed) {
            pillSpeed.addEventListener('click', () => {
                const currentRate = speedSelect.value;
                const nextIdx = (speeds.indexOf(currentRate) + 1) % speeds.length;
                const nextRate = speeds[nextIdx];
                speedSelect.value = nextRate;
                tts.setRate(nextRate);
                valSpeed.textContent = `${nextRate}x`;
            });
        }

        const pillLoop = document.getElementById('sheet-toggle-loop');
        const valLoop = document.getElementById('sheet-val-loop');
        if (pillLoop && valLoop) {
            pillLoop.addEventListener('click', () => {
                loopToggle.checked = !loopToggle.checked;
                tts.setLoopSingleLine(loopToggle.checked);
                valLoop.textContent = loopToggle.checked ? 'ON' : 'OFF';
                pillLoop.classList.toggle('active', loopToggle.checked);
            });
        }
    }

    function openDialogueSheet() {
        const sheetOverlay = document.getElementById('dialogue-sheet-overlay');
        const sheetList = document.getElementById('sheet-dialogue-list');
        if (!sheetOverlay || !sheetList) return;

        // Render Grouped dialogues
        let html = '';
        allHomeworkSets.forEach(set => {
            html += `<div class="sheet-group-title">📅 ${set.title}</div>`;
            set.dialogues.forEach(d => {
                const isSelected = currentHomeworkSet?.id === set.id && currentDialogue?.id === d.id;
                html += `
                    <div class="sheet-dialogue-item ${isSelected ? 'active' : ''}" data-set-id="${set.id}" data-dialogue-id="${d.id}">
                        <div class="sheet-item-info">
                            <span class="sheet-item-title">${d.title}</span>
                            <span class="sheet-item-meta">💡 ${d.topic || ''}</span>
                        </div>
                        <span class="sheet-item-badge">${d.level || 'HSK'}</span>
                    </div>
                `;
            });
        });
        sheetList.innerHTML = html;

        sheetList.querySelectorAll('.sheet-dialogue-item').forEach(item => {
            item.addEventListener('click', (e) => {
                const setId = e.currentTarget.dataset.setId;
                const dialogueId = e.currentTarget.dataset.dialogueId;
                selectDialogue(setId, dialogueId);
                closeDialogueSheet();
            });
        });

        // Sync pill values
        const valPinyin = document.getElementById('sheet-val-pinyin');
        const pillPinyin = document.getElementById('sheet-toggle-pinyin');
        const pinyinLabels = { 'always': '常時', 'hover': 'タップ時', 'hidden': '非表示' };
        if (valPinyin) valPinyin.textContent = pinyinLabels[pinyinToggle.value] || '常時';
        if (pillPinyin) pillPinyin.classList.toggle('active', pinyinToggle.value !== 'hidden');

        const valJa = document.getElementById('sheet-val-ja');
        const pillJa = document.getElementById('sheet-toggle-ja');
        if (valJa) valJa.textContent = jaToggle.checked ? 'ON' : 'OFF';
        if (pillJa) pillJa.classList.toggle('active', jaToggle.checked);

        const valSpeed = document.getElementById('sheet-val-speed');
        if (valSpeed) valSpeed.textContent = `${speedSelect.value}x`;

        const valLoop = document.getElementById('sheet-val-loop');
        const pillLoop = document.getElementById('sheet-toggle-loop');
        if (valLoop) valLoop.textContent = loopToggle.checked ? 'ON' : 'OFF';
        if (pillLoop) pillLoop.classList.toggle('active', loopToggle.checked);

        sheetOverlay.classList.remove('hidden');
    }

    function closeDialogueSheet() {
        const sheetOverlay = document.getElementById('dialogue-sheet-overlay');
        if (sheetOverlay) sheetOverlay.classList.add('hidden');
    }

    // Touch Gestures: Horizontal Swipe for iPhone 15 Plus & Mobile
    function setupTouchGestures() {
        let touchStartX = 0;
        let touchStartY = 0;
        let touchStartTime = 0;

        window.addEventListener('touchstart', (e) => {
            if (e.touches.length !== 1) return;
            touchStartX = e.touches[0].clientX;
            touchStartY = e.touches[0].clientY;
            touchStartTime = Date.now();
        }, { passive: true });

        window.addEventListener('touchend', (e) => {
            if (e.changedTouches.length !== 1) return;
            const sheet = document.getElementById('dialogue-sheet-overlay');
            if (sheet && !sheet.classList.contains('hidden')) return;
            const helpModal = document.getElementById('help-modal');
            if (helpModal && !helpModal.classList.contains('hidden')) return;

            const touchEndX = e.changedTouches[0].clientX;
            const touchEndY = e.changedTouches[0].clientY;
            const dx = touchEndX - touchStartX;
            const dy = touchEndY - touchStartY;
            const dt = Date.now() - touchStartTime;

            // Horizontal flick: within 500ms, dx > 45px, and primarily horizontal (|dx| > |dy| * 1.5)
            if (dt < 500 && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) {
                if (!currentDialogue) return;
                if (dx < 0) {
                    // Swipe Left (Flick left with thumb) -> Next Line
                    if (selectedLineIndex < currentDialogue.lines.length - 1) {
                        selectLine(selectedLineIndex + 1, true);
                    }
                } else {
                    // Swipe Right (Flick right with thumb) -> Prev Line
                    if (selectedLineIndex > 0) {
                        selectLine(selectedLineIndex - 1, true);
                    }
                }
            }
        }, { passive: true });
    }

    // Load Data
    loadData();
});
