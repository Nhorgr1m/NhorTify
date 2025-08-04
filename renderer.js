        // Default tracks
        let defaultTracks = [];

        // Database and tracks management
        let userTracks = [];
        let tracks = [...defaultTracks, ...userTracks];
        let currentTrack = 0;
        let isPlaying = false;
        let player = document.getElementById("player");
        let savedTrack = 0;
        let db = null;

        // IndexedDB setup for persistent storage
        async function initDB() {
            return new Promise((resolve, reject) => {
                const request = indexedDB.open("NhorgTifyDB", 2);
                
                request.onerror = () => {
                    console.error("Database error:", request.error);
                    reject(request.error);
                };
                
                request.onsuccess = () => {
                    db = request.result;
                    console.log("Database opened successfully");
                    resolve(db);
                };
                
                request.onupgradeneeded = (event) => {
                    db = event.target.result;
                    
                    // Create tracks store if it doesn't exist
                    if (!db.objectStoreNames.contains("tracks")) {
                        const tracksStore = db.createObjectStore("tracks", { 
                            keyPath: "id", 
                            autoIncrement: true 
                        });
                        tracksStore.createIndex("title", "title", { unique: false });
                        tracksStore.createIndex("artist", "artist", { unique: false });
                    }
                    
                    // Create files store for binary data
                    if (!db.objectStoreNames.contains("files")) {
                        const filesStore = db.createObjectStore("files", { 
                            keyPath: "id" 
                        });
                    }
                    
                    console.log("Database structure created/updated");
                };
            });
        }

        // Save track to IndexedDB
        async function saveTrackToDB(trackData, audioFile, coverFile) {
            if (!db) {
                await initDB();
            }
            
            const transaction = db.transaction(["tracks", "files"], "readwrite");
            const tracksStore = transaction.objectStore("tracks");
            const filesStore = transaction.objectStore("files");
            
            try {
                // Save track metadata
                const trackRequest = tracksStore.add({
                    title: trackData.title,
                    artist: trackData.artist,
                    dateAdded: new Date().toISOString(),
                    hasAudioFile: !!audioFile,
                    hasCoverFile: !!coverFile
                });
                
                return new Promise((resolve, reject) => {
                    trackRequest.onsuccess = async () => {
                        const trackId = trackRequest.result;
                        
                        try {
                            // Save audio file
                            if (audioFile) {
                                await new Promise((resolveFile) => {
                                    const audioRequest = filesStore.add({
                                        id: `audio_${trackId}`,
                                        type: 'audio',
                                        data: audioFile,
                                        trackId: trackId
                                    });
                                    audioRequest.onsuccess = () => resolveFile();
                                });
                            }
                            
                            // Save cover file
                            if (coverFile) {
                                await new Promise((resolveFile) => {
                                    const coverRequest = filesStore.add({
                                        id: `cover_${trackId}`,
                                        type: 'cover',
                                        data: coverFile,
                                        trackId: trackId
                                    });
                                    coverRequest.onsuccess = () => resolveFile();
                                });
                            }
                            
                            resolve(trackId);
                        } catch (error) {
                            reject(error);
                        }
                    };
                    
                    trackRequest.onerror = () => reject(trackRequest.error);
                });
            } catch (error) {
                throw error;
            }
        }

        // Load all tracks from IndexedDB
        async function loadTracksFromDB() {
            if (!db) {
                await initDB();
            }
            
            const transaction = db.transaction(["tracks", "files"], "readonly");
            const tracksStore = transaction.objectStore("tracks");
            const filesStore = transaction.objectStore("files");
            
            const tracksRequest = tracksStore.getAll();
            
            return new Promise((resolve, reject) => {
                tracksRequest.onsuccess = async () => {
                    const dbTracks = tracksRequest.result;
                    const loadedTracks = [];
                    
                    for (const track of dbTracks) {
                        const loadedTrack = {
                            id: track.id,
                            title: track.title,
                            artist: track.artist,
                            file: null,
                            cover: null,
                            isUserTrack: true
                        };
                        
                        // Load audio file
                        if (track.hasAudioFile) {
                            const audioRequest = filesStore.get(`audio_${track.id}`);
                            await new Promise((resolveAudio) => {
                                audioRequest.onsuccess = () => {
                                    if (audioRequest.result) {
                                        loadedTrack.file = audioRequest.result.data;
                                    }
                                    resolveAudio();
                                };
                                audioRequest.onerror = () => resolveAudio();
                            });
                        }
                        
                        // Load cover file
                        if (track.hasCoverFile) {
                            const coverRequest = filesStore.get(`cover_${track.id}`);
                            await new Promise((resolveCover) => {
                                coverRequest.onsuccess = () => {
                                    if (coverRequest.result) {
                                        loadedTrack.cover = coverRequest.result.data;
                                    }
                                    resolveCover();
                                };
                                coverRequest.onerror = () => resolveCover();
                            });
                        }
                        
                        loadedTracks.push(loadedTrack);
                    }
                    
                    resolve(loadedTracks);
                };
                
                tracksRequest.onerror = () => reject(tracksRequest.error);
            });
        }

        // Delete track from IndexedDB
        async function deleteTrackFromDB(trackId) {
            if (!db) {
                await initDB();
            }
            
            const transaction = db.transaction(["tracks", "files"], "readwrite");
            const tracksStore = transaction.objectStore("tracks");
            const filesStore = transaction.objectStore("files");
            
            // Delete track metadata
            tracksStore.delete(trackId);
            
            // Delete associated files
            filesStore.delete(`audio_${trackId}`);
            filesStore.delete(`cover_${trackId}`);
            
            return new Promise((resolve, reject) => {
                transaction.oncomplete = () => resolve();
                transaction.onerror = () => reject(transaction.error);
            });
        }

        // Initialize storage and load saved tracks
        async function initStorage() {
            try {
                await initDB();
                const savedTracks = await loadTracksFromDB();
                userTracks = savedTracks;
                tracks = [...defaultTracks, ...userTracks];
                generatePlaylist();
                
                if (savedTracks.length > 0) {
                    showNotification(`Загружено ${savedTracks.length} сохраненных треков`);
                }
            } catch (error) {
                console.error("Error initializing storage:", error);
                showNotification("Ошибка при загрузке сохраненных треков", "error");
            }
        }

        // Show notification
        function showNotification(message, type = 'success') {
            const notification = document.createElement('div');
            notification.className = `notification ${type}`;
            notification.textContent = message;
            document.body.appendChild(notification);
            
            setTimeout(() => notification.classList.add('show'), 100);
            setTimeout(() => {
                notification.classList.remove('show');
                setTimeout(() => document.body.removeChild(notification), 400);
            }, 3000);
        }

        // Load track with enhanced functionality
        function loadTrack() {
            const track = tracks[currentTrack];
            
            if (track.file.startsWith("data:audio")) {
                player.src = track.file;
            } else {
                player.src = track.file;
            }
            
            document.getElementById("track-name").textContent = track.title;
            document.getElementById("track-artist").textContent = track.artist || "Неизвестный исполнитель";
            
            const coverElement = document.getElementById("cover");
            if (track.cover) {
                coverElement.src = track.cover;
                coverElement.onerror = function() {
                    this.src = "https://via.placeholder.com/70/8a2be2/white?text=♫";
                };
            } else {
                coverElement.src = "https://via.placeholder.com/70/8a2be2/white?text=♫";
            }
            
            updatePlaylist();
            updatePlayPauseButton();
        }

        function formatTime(sec) {
            let minutes = Math.floor(sec / 60);
            let seconds = Math.floor(sec % 60);
            if (seconds < 10) seconds = "0" + seconds;
            return `${minutes}:${seconds}`;
        }

        function togglePlayPause() {
            if (isPlaying) {
                pause();
            } else {
                play();
            }
        }

        function play() {
            player.play().catch((err) => {
                console.error("Ошибка воспроизведения:", err);
                showNotification("Ошибка воспроизведения трека", "error");
            });
            isPlaying = true;
            updatePlayPauseButton();
        }

        function pause() {
            player.pause();
            isPlaying = false;
            updatePlayPauseButton();
        }

        function fileToBase64(file) {
            return new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = reject;
                reader.readAsDataURL(file);
            });
        }

        // Enhanced keyboard controls
        document.addEventListener("keydown", function (e) {
            const tag = document.activeElement.tagName.toLowerCase();
            if (tag === "input" || tag === "textarea") return;

            if (e.code === "Space") {
                e.preventDefault();
                togglePlayPause();
            }
            if (e.code === "ArrowRight") {
                e.preventDefault();
                next();
            }
            if (e.code === "ArrowLeft") {
                e.preventDefault();
                prev();
            }
        });

        function updatePlayPauseButton() {
            const btn = document.getElementById("playPauseBtn");
            btn.textContent = isPlaying ? "⏸" : "▶";
            btn.style.transform = isPlaying ? "scale(1.1)" : "scale(1)";
        }

        function next() {
            currentTrack++;
            if (currentTrack >= tracks.length) currentTrack = 0;
            loadTrack();
            if (isPlaying) play();
            showNotification(`Следующий трек: ${tracks[currentTrack].title}`);
        }

        function prev() {
            currentTrack--;
            if (currentTrack < 0) currentTrack = tracks.length - 1;
            loadTrack();
            if (isPlaying) play();
            showNotification(`Предыдущий трек: ${tracks[currentTrack].title}`);
        }

        function generatePlaylist() {
            let playlist = document.getElementById("playlist");
            playlist.innerHTML = "";

            tracks.forEach((track, index) => {
                let li = document.createElement("li");
                
                li.innerHTML = `
                    <div class="track-item">
                        <div class="track-info-item">
                            <img src="${track.cover || 'https://via.placeholder.com/50/8a2be2/white?text=♫'}"
                                 alt="Cover"
                                 class="track-cover"
                                 onerror="this.src='https://via.placeholder.com/50/8a2be2/white?text=♫'">
                            <div class="track-details-item">
                                <div class="track-title">${track.title}</div>
                                <div class="track-artist">${track.artist || 'Неизвестный исполнитель'}</div>
                            </div>
                        </div>
                        ${index >= defaultTracks.length
                            ? `<button class="delete-btn" data-index="${index}">✖</button>`
                            : ""
                        }
                    </div>
                `;
                
                if (index === currentTrack) {
                    li.classList.add("current");
                }
                
                li.addEventListener("click", (e) => {
                    if (!e.target.classList.contains('delete-btn')) {
                        currentTrack = index;
                        loadTrack();
                        play();
                        showNotification(`Воспроизводится: ${track.title}`);
                    }
                });

                playlist.appendChild(li);

                // Delete track functionality
                const deleteBtn = li.querySelector(".delete-btn");
                if (deleteBtn) {
                    deleteBtn.addEventListener("click", async (e) => {
                        e.stopPropagation();
                        const localIndex = index - defaultTracks.length;
                        const trackToDelete = userTracks[localIndex];
                        const trackTitle = trackToDelete.title;
                        
                        try {
                            // Delete from database if it has an ID (saved track)
                            if (trackToDelete.id) {
                                await deleteTrackFromDB(trackToDelete.id);
                            }
                            
                            // Remove from arrays
                            userTracks.splice(localIndex, 1);
                            tracks = [...defaultTracks, ...userTracks];

                            if (currentTrack === index) {
                                pause();
                                currentTrack = 0;
                                loadTrack();
                            } else if (currentTrack > index) {
                                currentTrack--;
                            }

                            generatePlaylist();
                            showNotification(`Трек "${trackTitle}" удален навсегда`, "error");
                        } catch (error) {
                            console.error("Error deleting track:", error);
                            showNotification("Ошибка при удалении трека", "error");
                        }
                    });
                }
            });
        }

        function updatePlaylist() {
            const playlistItems = document.querySelectorAll("#playlist li");
            playlistItems.forEach((item, index) => {
                item.classList.toggle("current", index === currentTrack);
            });
        }

        function toggleMute() {
            player.muted = !player.muted;
            const muteButton = document.getElementById("muteBtn");
            muteButton.textContent = player.muted ? "🔇" : "🔊";
            showNotification(player.muted ? "Звук отключен" : "Звук включен");
        }

        // Enhanced event listeners
        player.addEventListener("ended", () => {
            next();
            showNotification("Трек завершен, переход к следующему");
        });

        player.addEventListener("play", () => {
            isPlaying = true;
            updatePlayPauseButton();
        });

        player.addEventListener("pause", () => {
            isPlaying = false;
            updatePlayPauseButton();
        });

        player.addEventListener("timeupdate", () => {
            if (player.duration) {
                const progress = document.getElementById("progress");
                const progressPercent = (player.currentTime / player.duration) * 100;
                progress.value = progressPercent;
                progress.style.setProperty('--progress', progressPercent + '%');
                
                document.getElementById("currentTime").textContent = formatTime(player.currentTime);
                document.getElementById("duration").textContent = formatTime(player.duration);
            }
        });

        document.getElementById("progress").addEventListener("input", (e) => {
            if (player.duration) {
                player.currentTime = (e.target.value / 100) * player.duration;
            }
        });

        document.getElementById("volume").addEventListener("input", (e) => {
            player.volume = e.target.value;
            e.target.style.setProperty('--volume', (e.target.value * 100) + '%');
        });

        // Sidebar toggle functionality
        const hamburger = document.getElementById('hamburger');
        const sidebar = document.getElementById('sidebar');
        const sidebarOverlay = document.getElementById('sidebarOverlay');

        function toggleSidebar() {
            hamburger.classList.toggle('active');
            sidebar.classList.toggle('open');
            sidebarOverlay.classList.toggle('active');
        }

        function closeSidebar() {
            hamburger.classList.remove('active');
            sidebar.classList.remove('open');
            sidebarOverlay.classList.remove('active');
        }

        // Event listeners for sidebar
        hamburger.addEventListener('click', toggleSidebar);
        sidebarOverlay.addEventListener('click', closeSidebar);

        // Close sidebar when clicking on nav items
        document.querySelectorAll('.nav-item').forEach(item => {
            item.addEventListener('click', () => {
                setTimeout(closeSidebar, 200); // Small delay for better UX
            });
        });

        // Close sidebar on Escape key
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && sidebar.classList.contains('open')) {
                closeSidebar();
            }
        });

        // Navigation functionality
        const uploadMenuBtn = document.getElementById("uploadMenuBtn");
        const uploadSection = document.getElementById("upload-section");
        const homeBtn = document.getElementById("homeBtn");

        uploadMenuBtn.addEventListener("click", () => {
            document.querySelector(".section-title").style.display = "none";
            document.getElementById("playlist").style.display = "none";
            uploadSection.style.display = "block";
            
            // Update nav active state
            document.querySelectorAll('.nav-item').forEach(item => item.classList.remove('active'));
            uploadMenuBtn.classList.add('active');
        });

        homeBtn.addEventListener("click", () => {
            document.querySelector(".section-title").style.display = "block";
            document.getElementById("playlist").style.display = "grid";
            uploadSection.style.display = "none";
            
            // Update nav active state
            document.querySelectorAll('.nav-item').forEach(item => item.classList.remove('active'));
            homeBtn.classList.add('active');
        });

        // File input handlers
        document.getElementById("trackFile").addEventListener("change", function () {
            const fileName = this.files[0]?.name || "Файл не выбран";
            document.getElementById("trackFileName").textContent = fileName;
        });

        document.getElementById("trackCover").addEventListener("change", function () {
            const fileName = this.files[0]?.name || "Файл не выбран";
            document.getElementById("coverFileName").textContent = fileName;
        });

        // Upload form handler with database storage
        document.getElementById("uploadForm").addEventListener("submit", async function (e) {
            e.preventDefault();

            const title = document.getElementById("trackTitle").value || "Без названия";
            const artist = document.getElementById("trackArtist").value || "Неизвестный исполнитель";
            const trackFile = document.getElementById("trackFile").files[0];
            const coverFile = document.getElementById("trackCover").files[0];

            if (!trackFile) {
                showNotification("Выберите аудиофайл", "error");
                return;
            }

            // Show loading state
            const uploadBtn = document.querySelector('.upload-btn');
            const originalText = uploadBtn.textContent;
            uploadBtn.textContent = "💾 Сохраняется...";
            uploadBtn.classList.add('loading');
            uploadBtn.disabled = true;

            try {
                // Convert files to base64 for immediate use
                const fileBase64 = await fileToBase64(trackFile);
                const coverBase64 = coverFile ? await fileToBase64(coverFile) : "";

                // Save to database
                const trackId = await saveTrackToDB(
                    { title, artist },
                    fileBase64,
                    coverBase64
                );

                // Create track object for immediate use
                const newTrack = {
                    id: trackId,
                    file: fileBase64,
                    title: title,
                    artist: artist,
                    cover: coverBase64,
                    isUserTrack: true
                };

                userTracks.push(newTrack);
                tracks = [...defaultTracks, ...userTracks];
                generatePlaylist();

                // Clear form
                document.getElementById("uploadForm").reset();
                document.getElementById("trackFileName").textContent = "Файл не выбран";
                document.getElementById("coverFileName").textContent = "Файл не выбран";

                // Return to home
                document.querySelector(".section-title").style.display = "block";
                document.getElementById("playlist").style.display = "grid";
                uploadSection.style.display = "none";
                
                // Update nav active state
                document.querySelectorAll('.nav-item').forEach(item => item.classList.remove('active'));
                homeBtn.classList.add('active');

                showNotification(`✅ Трек "${title}" сохранен навсегда!`);

            } catch (error) {
                console.error("Ошибка при сохранении:", error);
                showNotification("❌ Ошибка при сохранении трека", "error");
            } finally {
                // Reset button state
                uploadBtn.textContent = originalText;
                uploadBtn.classList.remove('loading');
                uploadBtn.disabled = false;
            }
        });

        // Initialize the player and load saved tracks
        async function initializePlayer() {
            // Initialize storage first
            await initStorage();
            
            // Then setup player
            loadTrack();
            generatePlaylist();
            document.getElementById("volume").style.setProperty('--volume', '100%');
            
            // Welcome message
            setTimeout(() => {
                const totalTracks = userTracks.length;
                if (totalTracks > 0) {
                    showNotification(`🎵 NhorgTify готов! У вас ${totalTracks} сохраненных треков`);
                } else {
                    showNotification("🎵 Добро пожаловать в NhorgTify!");
                }
            }, 1000);
        }

        // Start the application
        initializePlayer();