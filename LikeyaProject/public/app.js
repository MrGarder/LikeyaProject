// Основная логика главной страницы

        window.currentUser = null;
        window.userFavorites = [];
        let authMode = 'login';
        let currentTab = 'home';
        const API_URL = '/api';
        const authHeaders = () => ({ 'Authorization': 'Bearer ' + (localStorage.getItem('token') || '') });
        if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(()=>{}));

        const CATEGORIES = [
            { id: 'const', name: 'Конституционное право', icon: 'fa-landmark', img: 'https://images.unsplash.com/photo-1541872703-74c5e44368f9?q=80&w=400' },
            { id: 'civil', name: 'Гражданское право', icon: 'fa-scale-balanced', img: 'https://images.unsplash.com/photo-1453728013993-6d66e9c9123a?q=80&w=400' },
            { id: 'criminal', name: 'Уголовное право', icon: 'fa-gavel', img: 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?q=80&w=400' },
            { id: 'arbitration', name: 'Арбитражный процесс', icon: 'fa-scroll', img: 'https://images.unsplash.com/photo-1505664194779-8beaceb93744?q=80&w=400' },
            { id: 'international', name: 'Международное право', icon: 'fa-globe', img: 'https://images.unsplash.com/photo-1618042164219-62c820f10723?q=80&w=400' },
            { id: 'labor', name: 'Трудовое право', icon: 'fa-briefcase', img: 'https://images.unsplash.com/photo-1521791136064-7986c2920216?q=80&w=400' },
            { id: 'admin', name: 'Административное право', icon: 'fa-building-columns', img: 'https://images.unsplash.com/photo-1541872703-74c5e44368f9?q=80&w=400' },
            { id: 'tax', name: 'Налоговое право', icon: 'fa-coins', img: 'https://images.unsplash.com/photo-1453728013993-6d66e9c9123a?q=80&w=400' },
            { id: 'family', name: 'Семейное право', icon: 'fa-people-roof', img: 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?q=80&w=400' },
            { id: 'land', name: 'Земельное право', icon: 'fa-seedling', img: 'https://images.unsplash.com/photo-1505664194779-8beaceb93744?q=80&w=400' },
            { id: 'eco', name: 'Экологическое право', icon: 'fa-leaf', img: 'https://images.unsplash.com/photo-1618042164219-62c820f10723?q=80&w=400' },
            { id: 'finance', name: 'Финансовое право', icon: 'fa-money-bill-wave', img: 'https://images.unsplash.com/photo-1521791136064-7986c2920216?q=80&w=400' },
            { id: 'business', name: 'Предпринимательское право', icon: 'fa-handshake', img: 'https://images.unsplash.com/photo-1541872703-74c5e44368f9?q=80&w=400' },
            { id: 'social', name: 'Право социального обеспечения', icon: 'fa-hand-holding-heart', img: 'https://images.unsplash.com/photo-1453728013993-6d66e9c9123a?q=80&w=400' },
            { id: 'crimproc', name: 'Уголовный процесс', icon: 'fa-user-shield', img: 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?q=80&w=400' },
            { id: 'civproc', name: 'Гражданский процесс', icon: 'fa-file-contract', img: 'https://images.unsplash.com/photo-1505664194779-8beaceb93744?q=80&w=400' },
            { id: 'history', name: 'История государства и права', icon: 'fa-book-open', img: 'https://images.unsplash.com/photo-1618042164219-62c820f10723?q=80&w=400' },
            { id: 'theory', name: 'Теория государства и права', icon: 'fa-lightbulb', img: 'https://images.unsplash.com/photo-1521791136064-7986c2920216?q=80&w=400' },
            { id: 'forensics', name: 'Криминалистика', icon: 'fa-magnifying-glass', img: 'https://images.unsplash.com/photo-1541872703-74c5e44368f9?q=80&w=400' },
            { id: 'ethics', name: 'Адвокатура и юридическая этика', icon: 'fa-user-tie', img: 'https://images.unsplash.com/photo-1453728013993-6d66e9c9123a?q=80&w=400' },
            { id: 'info', name: 'Информационное право', icon: 'fa-laptop-code', img: 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?q=80&w=400' },
            { id: 'muslim', name: 'Мусульманское и обычное право', icon: 'fa-star-and-crescent', img: 'https://images.unsplash.com/photo-1505664194779-8beaceb93744?q=80&w=400' },
            { id: 'municipal', name: 'Муниципальное право', icon: 'fa-city', img: 'https://images.unsplash.com/photo-1618042164219-62c820f10723?q=80&w=400' },
            { id: 'ip', name: 'Интеллектуальное право', icon: 'fa-copyright', img: 'https://images.unsplash.com/photo-1521791136064-7986c2920216?q=80&w=400' },
            { id: 'other', name: 'Другое', icon: 'fa-folder-open', img: 'https://images.unsplash.com/photo-1541872703-74c5e44368f9?q=80&w=400' }
        ];

        let presentations = [];

        // Функция открывания/закрывания моб. меню
        function toggleMobSearch() {
            const bar = document.getElementById('mobSearchBar'), inp = document.getElementById('searchInputMob');
            const show = bar.classList.contains('hidden');
            bar.classList.toggle('hidden', !show);
            if (show) inp.focus(); else { inp.value = ''; document.getElementById('searchInput').value = ''; handleSearch(); }
        }

        function aboutGo(id) { const el = document.getElementById(id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }

        function toggleSidebar() {
            const sidebar = document.getElementById('sidebar');
            const overlay = document.getElementById('sidebarOverlay');
            
            if (sidebar.classList.contains('-translate-x-full')) {
                sidebar.classList.remove('-translate-x-full');
                overlay.classList.remove('hidden');
            } else {
                sidebar.classList.add('-translate-x-full');
                overlay.classList.add('hidden');
            }
        }

        // Загрузка презентаций из MongoDB
        async function fetchPresentationsFromDB() {
            try {
                const res = await fetch(`${API_URL}/presentations`);
                if (res.ok) {
                    const dbItems = await res.json();
                    if (dbItems && dbItems.length > 0) {
                        presentations = dbItems.map(item => ({ ...item, id: item._id || item.id }));
                    }
                }
            } catch (err) {
                console.error('Ошибка загрузки презентаций из базы:', err);
            }
            renderPresentations(presentations);
            renderPopularWidget();
        }

        window.onload = function() {
            renderCategories();
            setupPostMessageListener();
            fetchPresentationsFromDB();
            
            const savedToken = localStorage.getItem('token');
            const savedUser = localStorage.getItem('user');
            if (savedToken && savedUser) {
                window.currentUser = JSON.parse(savedUser);
                window.renderUserUI(window.currentUser);
            } else {
                location.replace('/login.html');
            }
        };

        function setupPostMessageListener() {
            window.addEventListener('message', function(event) {
                if (event.data && event.data.type === 'LikeyaProject_QUIZ_COMPLETE') {
                    const { score, isCorrect } = event.data;
                    let savedUser = JSON.parse(localStorage.getItem('user')) || window.currentUser;
                    if (!savedUser) return;
                    if (!savedUser.stats) savedUser.stats = { correct: 0, wrong: 0, total: 0 };
                    savedUser.stats.total += 1;
                    if (isCorrect) savedUser.stats.correct += 1; else savedUser.stats.wrong += 1;
                    localStorage.setItem('user', JSON.stringify(savedUser));
                    window.currentUser = savedUser;
                    showInfoModal('Результат учтен!', `Результат: ${score}%. Статистика обновлена в профиле.`);
                }
            });
        }

        window.renderUserUI = function(user) {
            const sidebar = document.getElementById('sidebarUserProfile');
            const header = document.getElementById('headerAuthWidget');
            if (user) {
                if (sidebar) sidebar.innerHTML = `
                    <div class="flex items-center space-x-3 cursor-pointer">
                        <a href="profile.html" class="w-9 h-9 rounded-full bg-gold/20 border border-gold flex items-center justify-center text-gold font-bold text-xs hover:bg-gold/40 transition relative overflow-hidden shrink-0">${(user.fullName || 'Ю').charAt(0).toUpperCase()}<img src="${API_URL}/social/avatar/${user._id || user.id}" alt="" class="absolute inset-0 w-full h-full object-cover" onerror="this.remove()"></a>
                        <div class="min-w-0 flex-1">
                            <a href="profile.html" class="text-xs font-semibold text-white truncate hover:text-gold transition block">${user.fullName || 'Юрист'}</a>
                            <div class="text-[10px] text-gold truncate">${user.role || 'Пользователь'}</div>
                        </div>
                        <a href="profile.html#settings" class="text-gray-500 hover:text-gold text-sm transition p-1" title="Настройки" aria-label="Настройки"><i class="fa-solid fa-gear"></i></a>
                    </div>`;
                if (header) header.innerHTML = `
                    <div class="flex items-center space-x-2 sm:space-x-3 text-xs">
                        <a href="profile.html" aria-label="Профиль" class="inline-flex items-center justify-center w-9 h-9 sm:w-auto sm:h-auto rounded-full border border-gold/40 sm:border-0 text-gray-300 font-medium hover:text-gold transition sm:border-b sm:border-dashed sm:border-gold/40 sm:rounded-none sm:pb-0.5"><i class="fa-regular fa-user sm:mr-1"></i><span class="hidden sm:inline">Профиль</span></a>
                    </div>`;
            } else {
                if (sidebar) sidebar.innerHTML = `<button onclick="openAuthModal('login'); toggleSidebar();" class="w-full bg-gold/10 border border-gold/40 text-gold py-2 rounded-lg text-xs font-semibold hover:bg-gold/20 transition btn-gold-glow">Вход / Регистрация</button>`;
                if (header) header.innerHTML = `<button onclick="openAuthModal('login')" class="bg-gold text-vintage-bg font-semibold px-3 py-1 sm:px-4 sm:py-1.5 rounded-full text-xs hover:bg-gold-light transition btn-gold-glow">Войти</button>`;
            }
        };

        function renderCategories() {
            const sel = document.getElementById('presCategory');
            if (sel) sel.innerHTML = CATEGORIES.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
            const container = document.getElementById('categoriesGrid');
            if (!container) return;
            const catCard = cat => `
                <div onclick="filterByCategory('${cat.id}')" class="group relative h-28 rounded-lg overflow-hidden border border-vintage-border/85 cursor-pointer shadow-md hover:border-gold/60 transition duration-300 transform hover:-translate-y-1">
                    <img src="${cat.img}" class="absolute inset-0 w-full h-full object-cover group-hover:scale-110 transition duration-500 opacity-40">
                    <div class="absolute inset-0 bg-gradient-to-t from-vintage-sidebar/90 via-vintage-card/70 to-transparent p-3 flex flex-col justify-between">
                        <i class="fa-solid ${cat.icon} text-lg text-gold"></i>
                        <span class="font-serif font-bold text-xs text-gray-200 leading-tight">${cat.name}</span>
                    </div>
                </div>`;
            const FIRST = 6;
            container.innerHTML = CATEGORIES.slice(0, FIRST).map(catCard).join('');
            const rest = CATEGORIES.slice(FIRST);
            if (!rest.length) return;
            if (!document.getElementById('categoriesMoreWrap')) {
                container.insertAdjacentHTML('afterend', `
                    <div id="categoriesMoreWrap" class="cats-wrap"><div class="overflow-hidden"><div id="categoriesMore" class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pt-4"></div></div></div>
                    <div class="text-center mt-4"><button id="toggleCatsBtn" onclick="toggleCategories()" class="inline-flex items-center gap-2 border border-gold/40 text-gold px-5 py-2 rounded-full text-xs font-semibold hover:bg-gold/10 transition"></button></div>`);
            }
            const more = document.getElementById('categoriesMore');
            more.innerHTML = rest.map((cat, i) => `<div class="cat-anim" style="transition-delay:${i * 40}ms">${catCard(cat)}</div>`).join('');
            updateCatsButton();
        }

        function updateCatsButton() {
            const open = document.getElementById('categoriesMoreWrap').classList.contains('open');
            document.getElementById('toggleCatsBtn').innerHTML = open
                ? `Свернуть <i class="fa-solid fa-chevron-up text-[10px]"></i>`
                : `Показать все (${CATEGORIES.length}) <i class="fa-solid fa-chevron-down text-[10px]"></i>`;
        }

        function toggleCategories() {
            document.getElementById('categoriesMoreWrap').classList.toggle('open');
            updateCatsButton();
        }

        function updateFavCount() {
            const alive = new Set(presentations.map(p => String(p.id)));
            document.getElementById('fav-count').innerText = (window.userFavorites || []).filter(f => alive.has(String(f))).length;
        }

        function renderPresentations(items = presentations, gridId = 'presentationsGrid') {
            updateFavCount();
            const vertical = gridId === 'presentationsGridV';
            const container = document.getElementById(gridId);
            const countEl = document.getElementById('presentationsCount');
            if (countEl) countEl.innerText = items.length;
            if (!container) return;

            if (items.length === 0) {
                container.innerHTML = `<div class="col-span-full text-center py-12 text-gray-500 animate-fade-in"><i class="fa-solid fa-box-open text-3xl mb-2 text-gold/40"></i><p class="text-sm">Материалы не найдены</p></div>`;
                return;
            }

            container.innerHTML = items.map(item => {
                const isFav = window.userFavorites.includes(item.id);
                const isAuthor = window.currentUser && (item.author === window.currentUser.fullName || (item.authorId && item.authorId === (window.currentUser.id || window.currentUser._id)));
                const canDelete = window.currentUser && (isAuthor || !item.author || ['Администратор', 'Модератор'].includes(window.currentUser.role));

                return `
                <div class="bg-vintage-card/85 backdrop-blur-sm border border-vintage-border rounded-xl overflow-hidden card-hover-effect flex flex-col justify-between group shadow-lg animate-fade-in">
                    <div>
                        <div class="relative ${vertical ? 'aspect-[3/4]' : 'h-40'} overflow-hidden cursor-pointer" onclick="openModal('${item.id}')">
                            <img src="${item.img || 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?q=80&w=600'}" alt="${item.title}" loading="lazy" decoding="async" class="w-full h-full object-cover group-hover:scale-105 transition duration-500">
                            <div class="absolute inset-0 bg-gradient-to-t from-vintage-card via-transparent to-black/30"></div>
                            <div class="absolute top-3 left-3 flex items-center space-x-2">
                                <span class="bg-black/70 text-gold border border-gold/30 text-[10px] font-semibold px-2 py-0.5 rounded font-mono">${item.type}</span>
                                <span class="bg-black/70 text-gray-300 text-[10px] px-2 py-0.5 rounded">${item.slides} стр.</span>${item.donations ? '<span class="bg-black/70 text-gold border border-gold/30 text-[10px] px-2 py-0.5 rounded">❤ Донаты</span>' : ''}
                            </div>
                            <button onclick="event.stopPropagation(); toggleFavorite('${item.id}')" class="absolute top-3 right-3 text-sm ${isFav ? 'text-gold' : 'text-gray-400 hover:text-gold'} transition transform hover:scale-125">
                                <i class="${isFav ? 'fa-solid' : 'fa-regular'} fa-star"></i>
                            </button>
                        </div>
                        <div class="${vertical ? 'p-3' : 'p-4'} space-y-2">
                            <div class="flex items-center justify-between text-[10px] uppercase font-semibold tracking-wider text-gold/80">
                                <span>${item.catName || 'Юриспруденция'}</span>
                                <span class="text-gray-300 flex items-center gap-1.5 max-w-[160px]" title="Автор: ${item.author || 'Неизвестно'}">${authorFace(item)}<span class="truncate normal-case">${item.author || 'Автор'}</span></span>
                            </div>
                            <h3 onclick="openModal('${item.id}')" class="font-serif text-sm font-bold text-gray-100 hover:text-gold transition cursor-pointer line-clamp-2">${item.title}</h3>
                        </div>
                    </div>
                    <div class="px-4 py-3 border-t border-vintage-border/50 flex items-center justify-between text-[11px] text-gray-400">
                        <span>${item.date || '2026'}</span>
                        <div class="flex items-center space-x-3">
                            <button onclick="openModal('${item.id}')" class="hover:text-gold transition" title="Просмотр"><i class="fa-regular fa-eye"></i></button>
                            <button onclick="downloadPresentation('${item.id}')" class="hover:text-gold transition" title="Скачать"><i class="fa-solid fa-download"></i></button>
                            ${canDelete ? `<button onclick="deletePresentation('${item.id}')" class="text-red-400 hover:text-red-300 transition" title="Удалить материал"><i class="fa-solid fa-trash-can"></i></button>` : ''}
                        </div>
                    </div>
                </div>`;
            }).join('');
        }

        function renderPopularWidget() {
            const container = document.getElementById('popularWidget');
            if (!container) return;
            const sorted = [...presentations].slice(0, 5);
            container.innerHTML = sorted.map((item, index) => `
                <div onclick="openModal('${item.id}')" class="flex items-center space-x-3 p-2 rounded-lg hover:bg-vintage-border/50 cursor-pointer transition group">
                    <span class="font-serif text-lg font-bold text-gold/60 group-hover:text-gold w-4 text-center">${index + 1}</span>
                    <img src="${item.img}" class="w-12 h-10 object-cover rounded border border-vintage-border shrink-0">
                    <div class="min-w-0 flex-1">
                        <h4 class="text-xs font-medium text-gray-200 group-hover:text-gold truncate transition">${item.title}</h4>
                        <div class="text-[10px] text-gray-400 mt-0.5 flex items-center space-x-2"><span class="bg-gold/10 text-gold px-1 rounded">${item.type}</span><span>•</span><span>${item.slides} стр.</span></div>
                    </div>
                </div>`).join('');
        }

        function switchTab(tab) {
            currentTab = tab;
            const hero = document.getElementById('heroSection');
            const categories = document.getElementById('categoriesSection');
            const sectionTitle = document.getElementById('sectionTitle');

            // Автоматическое закрытие боковой панели на смартфонах при переходе
            if (window.innerWidth < 768) {
                const sidebar = document.getElementById('sidebar');
                if (!sidebar.classList.contains('-translate-x-full')) {
                    toggleSidebar();
                }
            }

            document.querySelectorAll('.nav-item').forEach(el => el.className = 'nav-item flex items-center space-x-3 px-4 py-2.5 rounded-lg text-gray-400 hover:text-gold hover:bg-vintage-card transition duration-200');
            const activeNav = document.getElementById(`nav-${tab}`);
            if (activeNav) activeNav.className = 'nav-item flex items-center space-x-3 px-4 py-2.5 rounded-lg bg-gold/10 text-gold border border-gold/30 font-medium transition duration-200';

            document.querySelectorAll('.top-nav-item').forEach(el => el.className = 'top-nav-item hover:text-gold transition pb-0.5 border-b border-transparent text-gray-400');
            const activeTopNav = document.getElementById(`top-nav-${tab}`);
            if (activeTopNav) activeTopNav.className = 'top-nav-item text-gold border-b border-gold pb-0.5 transition';

            const aboutBox = document.getElementById('aboutSection');
            const listBox = document.getElementById('presentationsSection');
            const plBox = document.getElementById('playlistsSection');
            if (plBox) plBox.classList.toggle('hidden', tab !== 'playlists');
            if (tab === 'playlists') {
                [hero, categories, listBox, aboutBox].forEach(el => el && el.classList.add('hidden'));
                document.querySelector('main')?.scrollTo({ top: 0 });
                return;
            }
            if (tab === 'about') {
                if (hero) hero.classList.add('hidden');
                if (categories) categories.classList.add('hidden');
                if (listBox) listBox.classList.add('hidden');
                if (aboutBox) aboutBox.classList.remove('hidden');
                const mainBox = document.querySelector('main'); if (mainBox) mainBox.scrollTo({ top: 0 });
                return;
            }
            if (aboutBox) aboutBox.classList.add('hidden');
            if (listBox) listBox.classList.remove('hidden');

            if (tab === 'home') {
                if (hero) hero.classList.remove('hidden');
                if (categories) categories.classList.remove('hidden');
                if (sectionTitle) sectionTitle.innerHTML = '<span>Все презентации</span>';
                renderPresentations(presentations);
            } else if (tab === 'catalog') {
                if (hero) hero.classList.add('hidden');
                if (categories) categories.classList.remove('hidden');
                if (sectionTitle) sectionTitle.innerHTML = '<span>Каталог материалов</span>';
                renderPresentations(presentations);
            } else if (tab === 'popular') {
                if (hero) hero.classList.add('hidden');
                if (categories) categories.classList.add('hidden');
                if (sectionTitle) sectionTitle.innerHTML = '<span><i class="fa-solid fa-fire text-gold mr-2"></i>Популярные материалы</span>';
                renderPresentations([...presentations].sort((a,b) => (b.downloads || 0) - (a.downloads || 0)));
            } else if (tab === 'favorites') {
                if (hero) hero.classList.add('hidden');
                if (categories) categories.classList.add('hidden');
                if (sectionTitle) sectionTitle.innerHTML = '<span><i class="fa-solid fa-star text-gold mr-2"></i>Моё избранное</span>';
                renderPresentations(presentations.filter(p => window.userFavorites.includes(p.id)));
            } else if (tab === 'donate') {
                if (hero) hero.classList.add('hidden');
                if (categories) categories.classList.add('hidden');
                if (sectionTitle) sectionTitle.innerHTML = '<span><i class="fa-solid fa-heart text-gold mr-2"></i>Материалы с донатами</span>';
                renderPresentations(presentations.filter(p => p.donations));
            } else if (tab === 'profile') {
                if (hero) hero.classList.add('hidden');
                if (categories) categories.classList.add('hidden');
                location.href = 'profile.html';
            }
        }

        function renderProfileView() {
            const sectionTitle = document.getElementById('sectionTitle');
            const container = document.getElementById('presentationsGrid');
            if (!window.currentUser) { openAuthModal('login'); return; }

            if (sectionTitle) sectionTitle.innerHTML = `<span><i class="fa-solid fa-user-shield text-gold mr-2"></i>Профиль</span>`;
            
            const myItems = presentations.filter(p => p.author === window.currentUser.fullName || (p.authorId && p.authorId === (window.currentUser.id || window.currentUser._id)));
            
            const profileHeaderHtml = `
                <div class="col-span-full bg-vintage-card border border-vintage-border rounded-xl p-6 mb-6 shadow-xl flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div class="flex items-center space-x-4">
                        <div class="w-16 h-16 rounded-full bg-gold/20 border-2 border-gold flex items-center justify-center text-gold font-bold text-2xl">
                            ${(window.currentUser.fullName || 'Ю').charAt(0).toUpperCase()}
                        </div>
                        <div>
                            <h2 class="font-serif text-xl font-bold text-white">${window.currentUser.fullName}</h2>
                            <p class="text-xs text-gold">${window.currentUser.role || 'Пользователь'}</p>
                            <p class="text-[11px] text-gray-400 mt-1">Загружено материалов: <span class="text-gold font-bold">${myItems.length}</span></p>
                        </div>
                    </div>
                    <button onclick="openUploadModal()" class="bg-gold text-vintage-bg font-semibold px-5 py-2.5 rounded-lg text-xs hover:bg-gold-light transition btn-gold-glow">
                        <i class="fa-solid fa-cloud-arrow-up mr-2"></i>Загрузить новый материал
                    </button>
                </div>
            `;

            if (myItems.length === 0) {
                container.innerHTML = profileHeaderHtml + `
                    <div class="col-span-full text-center py-12 text-gray-500 bg-vintage-card/50 rounded-xl border border-vintage-border">
                        <i class="fa-solid fa-folder-open text-3xl mb-2 text-gold/40"></i>
                        <p class="text-sm">Вы еще не опубликовали ни одного материала.</p>
                        <button onclick="openUploadModal()" class="mt-4 text-xs text-gold underline hover:text-gold-light">Загрузить первый материал</button>
                    </div>`;
                return;
            }

            container.innerHTML = profileHeaderHtml + myItems.map(item => `
                <div class="bg-vintage-card/85 backdrop-blur-sm border border-vintage-border rounded-xl overflow-hidden card-hover-effect flex flex-col justify-between group shadow-lg animate-fade-in">
                    <div>
                        <div class="relative h-40 overflow-hidden cursor-pointer" onclick="openModal('${item.id}')">
                            <img src="${item.img || 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?q=80&w=600'}" alt="${item.title}" class="w-full h-full object-cover group-hover:scale-105 transition duration-500">
                            <div class="absolute inset-0 bg-gradient-to-t from-vintage-card via-transparent to-black/30"></div>
                            <div class="absolute top-3 left-3 flex items-center space-x-2">
                                <span class="bg-black/70 text-gold border border-gold/30 text-[10px] font-semibold px-2 py-0.5 rounded font-mono">${item.type}</span>
                                <span class="bg-black/70 text-gray-300 text-[10px] px-2 py-0.5 rounded">${item.slides} стр.</span>${item.donations ? '<span class="bg-black/70 text-gold border border-gold/30 text-[10px] px-2 py-0.5 rounded">❤ Донаты</span>' : ''}
                            </div>
                        </div>
                        <div class="p-4 space-y-2">
                            <span class="text-[10px] uppercase font-semibold tracking-wider text-gold/80">${item.catName || 'Юриспруденция'}</span>
                            <h3 onclick="openModal('${item.id}')" class="font-serif text-sm font-bold text-gray-100 hover:text-gold transition cursor-pointer line-clamp-2">${item.title}</h3>
                        </div>
                    </div>
                    <div class="px-4 py-3 border-t border-vintage-border/50 flex items-center justify-between text-[11px] text-gray-400">
                        <span>${item.date || '2026'}</span>
                        <div class="flex items-center space-x-3">
                            <button onclick="openModal('${item.id}')" class="hover:text-gold transition" title="Просмотр"><i class="fa-regular fa-eye"></i></button>
                            <button onclick="deletePresentation('${item.id}')" class="text-red-400 hover:text-red-300 transition flex items-center space-x-1 bg-red-500/10 border border-red-500/30 px-2 py-1 rounded hover:bg-red-500/20"><i class="fa-solid fa-trash-can"></i><span>Удалить</span></button>
                        </div>
                    </div>
                </div>`).join('');
        }

        function filterByCategory(catId) {
            const filtered = presentations.filter(p => p.category === catId);
            const catObj = CATEGORIES.find(c => c.id === catId);
            const sectionTitle = document.getElementById('sectionTitle');
            if (sectionTitle && catObj) sectionTitle.innerHTML = `<span>Категория: ${catObj.name}</span>`;
            renderPresentations(filtered);
        }

        function handleSearch() {
            const query = document.getElementById('searchInput').value.toLowerCase();
            renderPresentations(presentations.filter(p => p.title.toLowerCase().includes(query) || (p.description && p.description.toLowerCase().includes(query))));
        }

        async function toggleFavorite(id) {
            if (!window.currentUser) { openAuthModal('login'); return; }
            const before = [...window.userFavorites];
            const had = before.includes(id);
            window.userFavorites = had ? before.filter(f => f !== id) : [...before, id];
            updateFavCount();
            if (currentTab === 'favorites') switchTab('favorites'); else renderPresentations();
            try {
                const r = await fetch(`${API_URL}/favorites/${id}`, { method: 'POST', headers: authHeaders() });
                const d = await r.json().catch(() => ({}));
                if (!r.ok) throw new Error(d.message || 'Не удалось сохранить избранное');
                window.userFavorites = d.favorites.map(String);
                updateFavCount();
            } catch (err) {
                window.userFavorites = before;
                updateFavCount();
                if (currentTab === 'favorites') switchTab('favorites'); else renderPresentations();
                showInfoModal('Ошибка', err.message);
            }
        }

        // --- УДАЛЕНИЕ МАТЕРИАЛА С БАЗЫ ДАННЫХ ---
        async function deletePresentation(id) {
            if (!confirm('Вы действительно хотите удалить этот материал?')) return;
            try {
                const res = await fetch(`${API_URL}/presentations/${id}`, {
                    method: 'DELETE',
                    headers: authHeaders()
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.message || 'Ошибка удаления');

                presentations = presentations.filter(p => p.id !== id && p._id !== id);
                closeModal();
                if (currentTab === 'profile') {
                    renderProfileView();
                } else {
                    renderPresentations(presentations);
                }
                renderPopularWidget();
                showInfoModal('Успешно', 'Материал удален из базы данных.');
            } catch (err) {
                showInfoModal('Ошибка', err.message);
            }
        }

        // --- ПРОСМОТР МАТЕРИАЛА ---
        function openModal(id) {
            const item = presentations.find(p => p.id === id || p._id === id);
            if (!item) return;
            window.openedId = item.id || item._id;

            const isFav = window.userFavorites.includes(item.id);
            const isAuthor = window.currentUser && (item.author === window.currentUser.fullName || (item.authorId && item.authorId === (window.currentUser.id || window.currentUser._id)));
            const canDelete = window.currentUser && (isAuthor || !item.author || ['Администратор', 'Модератор'].includes(window.currentUser.role));

            const modalContent = document.getElementById('modalContent');
            document.getElementById('modalHeaderTitle').innerText = item.title;

            if (item.type === 'IMAGES' && item.slidesArray && item.slidesArray.length > 0) {
                window.currentSlideIndex = 0;
                window.activeSlidesList = item.slidesArray;
                renderSlideViewer();
            } else if (item.type === 'FOLDER' && (item.siteUrl || item.processedFolderHtml)) {
                modalContent.innerHTML = `
                    <div class="w-full h-full flex flex-col space-y-2">
                        <div class="flex items-center justify-between bg-vintage-sidebar p-2 rounded-lg border border-vintage-border text-xs">
                            <span class="text-gold font-mono uppercase font-bold"><i class="fa-solid fa-globe mr-1"></i> Автор: ${item.author || 'Неизвестно'}</span>
                            ${canDelete ? `<button onclick="deletePresentation('${item.id || item._id}')" class="text-red-400 hover:text-red-300 px-2 py-0.5 bg-red-500/10 border border-red-500/30 rounded"><i class="fa-solid fa-trash-can mr-1"></i>Удалить</button>` : ''}
                        </div>
                        <div class="lk-ifwrap"><iframe ${item.siteUrl ? `src="${item.siteUrl}" sandbox="allow-scripts allow-forms allow-popups allow-modals allow-presentation" allow="autoplay; fullscreen"` : `srcdoc="${item.processedFolderHtml.replace(/"/g, '&quot;')}" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"`}></iframe></div>
                    </div>`;
                lkZoom.frame(modalContent.querySelector('.lk-ifwrap'));
            } else if (item.type === 'PDF' && item.pdfData) {
                modalContent.innerHTML = `<div id="pdfBox" class="w-full flex-1 min-h-0 flex flex-col"></div>`;
                renderPdfViewer(document.getElementById('pdfBox'), item.pdfData);
            } else if (item.type === 'LINK' && item.externalUrl) {
                modalContent.innerHTML = `<div class="lk-ifwrap"><iframe src="${item.externalUrl}" sandbox="allow-scripts allow-same-origin allow-forms"></iframe></div>`;
                lkZoom.frame(modalContent.querySelector('.lk-ifwrap'));
            } else {
                modalContent.innerHTML = `
                    <div class="space-y-4 max-w-xl mx-auto w-full">
                        <div class="flex items-center justify-between text-xs text-gold uppercase font-semibold">
                            <span>${item.catName || 'Юриспруденция'} • ${item.type}</span>
                            <span>Автор: ${item.author || 'Неизвестно'}</span>
                        </div>
                        <h2 class="font-serif text-2xl font-bold text-white">${item.title}</h2>
                        <img src="${item.img}" class="w-full h-48 object-cover rounded-lg border border-vintage-border shadow-md">
                        <p class="text-sm text-gray-300 font-serif leading-relaxed">${item.description}</p>
                        <div class="pt-4 flex items-center justify-between border-t border-vintage-border">
                            <button onclick="toggleFavorite('${item.id || item._id}'); openModal('${item.id || item._id}')" class="flex items-center space-x-2 text-xs px-4 py-2.5 rounded-lg border border-vintage-border hover:border-gold/50 transition">
                                <i class="${isFav ? 'fa-solid text-gold' : 'fa-regular'} fa-star"></i><span>${isFav ? 'В избранном' : 'В избранное'}</span>
                            </button>
                            <div class="flex items-center space-x-2">
                                <button onclick="downloadPresentation('${item.id || item._id}')" class="bg-gold text-vintage-bg font-semibold px-5 py-2.5 rounded-lg text-xs hover:bg-gold-light transition btn-gold-glow"><i class="fa-solid fa-download mr-1"></i>Скачать</button>
                                ${canDelete ? `<button onclick="deletePresentation('${item.id || item._id}')" class="bg-red-500/20 border border-red-500/50 text-red-300 px-4 py-2.5 rounded-lg text-xs hover:bg-red-500/30 transition"><i class="fa-solid fa-trash-can mr-1"></i>Удалить</button>` : ''}
                            </div>
                        </div>
                    </div>`;
            }

            document.getElementById('presentationModal').classList.remove('hidden');
        }

        function renderSlideViewer() {
            const slides = window.activeSlidesList;
            const idx = window.currentSlideIndex;
            const modalContent = document.getElementById('modalContent');

            modalContent.innerHTML = `
                <div class="w-full h-full min-h-0 flex flex-col items-center justify-between space-y-3">
                    <button type="button" onclick="openSlidePicker()" class="text-xs text-gold font-mono shrink-0 border border-gold/30 rounded-full px-4 py-2 hover:bg-gold/10 transition"><i class="fa-solid fa-table-cells mr-2"></i>Слайд ${idx + 1} из ${slides.length}<span class="text-gray-400"> · все страницы</span></button>
                    ${lkZoom.imageHtml(slides[idx])}
                    <div class="flex items-center space-x-4 shrink-0 pt-1">
                        <button onclick="changeSlide(-1)" ${idx === 0 ? 'disabled class="opacity-50 cursor-not-allowed"' : ''} class="bg-vintage-bg border border-vintage-border text-gold px-4 py-2 rounded text-xs hover:bg-gold/10 transition"><i class="fa-solid fa-arrow-left mr-1"></i> Назад</button>
                        <button onclick="changeSlide(1)" ${idx === slides.length - 1 ? 'disabled class="opacity-50 cursor-not-allowed"' : ''} class="bg-gold text-vintage-bg font-semibold px-4 py-2 rounded text-xs hover:bg-gold-light transition">Вперед <i class="fa-solid fa-arrow-right ml-1"></i></button>
                    </div>
                </div>`;
            lkZoom.image(modalContent.querySelector('[data-zstage]'));
        }

        function changeSlide(dir) {
            window.currentSlideIndex += dir;
            renderSlideViewer();
        }

        function toggleFullScreenModal() {
            const containerBox = document.getElementById('modalContainerBox');
            const icon = document.getElementById('fullScreenIcon');

            if (!document.fullscreenElement) {
                containerBox.requestFullscreen().catch(err => {
                    showInfoModal('Ошибка', `Не удалось развернуть на весь экран: ${err.message}`);
                });
                icon.className = 'fa-solid fa-compress';
            } else {
                document.exitFullscreen();
                icon.className = 'fa-solid fa-expand';
            }
        }

        function closeModal() {
            if (document.fullscreenElement) {
                document.exitFullscreen().catch(() => {});
            }
            document.getElementById('presentationModal').classList.add('hidden');
        }

        function downloadPresentation(id) {
            window.lkSave(id);
        }

        // вход и регистрация — на отдельной странице
        function openAuthModal(mode = 'login') { location.href = '/login.html' + (mode === 'register' ? '#register' : ''); }
        function closeAuthModal() {}

        async function handleLogout() {
            try { await fetch('/api/auth/logout', { method: 'POST', headers: authHeaders() }); } catch { /* нет сети */ }
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            location.replace('/login.html');
        }

        function openUploadModal() {
            if (!window.currentUser) { openAuthModal('login'); return; }
            document.getElementById('uploadModal').classList.add('hidden');
            document.getElementById('uploadModal').classList.remove('hidden');
        }

        function closeUploadModal() { document.getElementById('uploadModal').classList.add('hidden'); }

        function toggleUploadType(typeVal) {
            const imgGroup = document.getElementById('imageUploadGroup');
            const folderGroup = document.getElementById('folderUploadGroup');
            const pdfGroup = document.getElementById('pdfUploadGroup');
            const linkGroup = document.getElementById('linkUploadGroup');
            const slidesGroup = document.getElementById('slidesCountGroup');

            imgGroup.classList.add('hidden');
            folderGroup.classList.add('hidden');
            pdfGroup.classList.add('hidden');
            linkGroup.classList.add('hidden');
            slidesGroup.classList.remove('hidden');

            if (typeVal === 'IMAGES') {
                imgGroup.classList.remove('hidden');
                slidesGroup.classList.add('hidden');
            } else if (typeVal === 'FOLDER') {
                folderGroup.classList.remove('hidden');
            } else if (typeVal === 'PDF') {
                pdfGroup.classList.remove('hidden');
            } else if (typeVal === 'LINK') {
                linkGroup.classList.remove('hidden');
            }
        }

        async function savePresentationToDB(fd) {
            const btn = document.querySelector('#uploadModal button[type="submit"]');
            const oldText = btn ? btn.innerText : '';
            if (btn) { btn.disabled = true; btn.innerText = 'Загрузка… не закрывайте страницу'; }
            try {
                const res = await fetch(`${API_URL}/presentations`, {
                    method: 'POST',
                    headers: authHeaders(),   // Content-Type выставит браузер сам (multipart)
                    body: fd
                });
                const savedItem = await res.json().catch(() => ({}));
                if (!res.ok) throw new Error(savedItem.message || 'Ошибка сохранения (' + res.status + ')');

                savedItem.id = savedItem._id || savedItem.id;
                presentations.unshift(savedItem);
                renderPresentations();
                renderPopularWidget();
                closeUploadModal();
                showInfoModal('Успешно', 'Материал сохранён навсегда — в том виде, как вы его загрузили.');
            } catch (err) {
                showInfoModal('Ошибка', 'Не удалось сохранить: ' + err.message);
            } finally {
                if (btn) { btn.disabled = false; btn.innerText = oldText; }
            }
        }

        async function handleCreatePresentation(e) {
            e.preventDefault();
            if (!window.currentUser) { openAuthModal('login'); return; }

            const title = document.getElementById('presTitle').value;
            const category = document.getElementById('presCategory').value;
            const type = document.getElementById('presType').value;
            const coverFile = document.getElementById('presCoverFile').files[0];
            const catObj = CATEGORIES.find(c => c.id === category);
            const defaultImg = 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?q=80&w=600';

            const fd = new FormData();
            fd.append('title', title);
            fd.append('category', category);
            fd.append('catName', catObj ? catObj.name : 'Юриспруденция');
            fd.append('type', type);
            fd.append('description', document.getElementById('presDesc').value);
            fd.append('slides', document.getElementById('presSlides').value || '1');

            if (type === 'IMAGES') {
                const files = document.getElementById('presImages').files;
                if (!files.length) { showInfoModal('Внимание', 'Выберите хотя бы одну картинку.'); return; }
                Array.from(files).forEach(f => fd.append('files', f));
            } else if (type === 'FOLDER') {
                const files = Array.from(document.getElementById('presFolderFiles').files);
                if (!files.length) { showInfoModal('Внимание', 'Выберите папку с сайтом.'); return; }
                if (!files.some(f => /\.html?$/i.test(f.name))) { showInfoModal('Ошибка', 'В выбранной папке не найден index.html.'); return; }
                // сначала пути, потом файлы — порядок совпадает
                files.forEach(f => fd.append('paths', f.webkitRelativePath || f.name));
                files.forEach(f => fd.append('files', f));
            } else if (type === 'PDF') {
                const f = document.getElementById('presPdfFile').files[0];
                if (!f) { showInfoModal('Внимание', 'Выберите PDF файл.'); return; }
                fd.append('files', f);
            } else if (type === 'LINK') {
                const url = document.getElementById('presExternalUrl').value.trim();
                if (!url) { showInfoModal('Внимание', 'Введите корректную ссылку.'); return; }
                fd.append('externalUrl', url);
            }
            fd.append('orientation', (document.querySelector('input[name=presOrient]:checked') || {}).value === 'vertical' ? 'vertical' : 'horizontal');
            fd.append('donations', document.getElementById('presDonations').checked ? '1' : '0');
            const goal = document.getElementById('presGoal').value;
            if (goal > 0) fd.append('donationGoal', goal);
            const price = Math.floor(Number(document.getElementById('presPrice').value));
            if (price > 0) fd.append('price', price);
            try {
                if (window.lkCoverBlob) fd.append('cover', window.lkCoverBlob, 'cover.jpg');
                else if (coverFile) fd.append('cover', await shrinkCover(coverFile), 'cover.jpg');
                else if (type === 'PDF') {
                    const blob = await makePdfCover(document.getElementById('presPdfFile').files[0]);
                    if (blob) fd.append('cover', blob, 'cover.jpg');
                }
            } catch (err) { /* без обложки — не страшно */ }
            savePresentationToDB(fd);
        }


        function showInfoModal(title, body) {
            document.getElementById('infoModalTitle').innerText = title;
            document.getElementById('infoModalBody').innerText = body;
            document.getElementById('infoModal').classList.add('hidden');
            document.getElementById('infoModal').classList.remove('hidden');
        }

        function closeInfoModal() { document.getElementById('infoModal').classList.add('hidden'); }
    