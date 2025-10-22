// Frontend-only e-library (IndexedDB)
const qs = s => document.querySelector(s);
const booksGrid = qs('#booksGrid');
const statusEl = qs('#status');
const addBtn = qs('#addBtn');
const modal = qs('#modal');
const closeModal = qs('#closeModal');
const cancelBtn = qs('#cancel');
const form = qs('#bookForm');
const search = qs('#search');
const emptyEl = qs('#empty');
const themeToggle = qs('#themeToggle');
const favToggle = qs('#favToggle');
const logoutBtn = qs('#logoutBtn');
// simple toast element
const toast = document.createElement('div'); toast.className = 'toast'; document.body.appendChild(toast);

function showToast(msg, ms=1800){ toast.textContent = msg; toast.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(()=>{ toast.classList.remove('show'); }, ms); }

// animate grid fade when toggling filters
function animateFavoritesToggle(cb){ booksGrid.classList.add('grid-fade'); setTimeout(()=>{ try{ cb && cb(); }catch(e){} booksGrid.classList.remove('grid-fade'); }, 220); }

const DB_NAME = 'elib_db_v1';
const DB_VERSION = 1;
const STORE_BOOKS = 'books';
const STORE_FILES = 'files';

let booksCache = [];
const urlCache = new Map();
let skipAutoSeed = false;
let showOnlyFavs = false;
let isLoggedIn = false;

function setStatus(t,c){ if (!statusEl) return; statusEl.textContent = t; if (c) statusEl.style.color = c }
function escapeHtml(s){ return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;') }

function openIndexedDB(){
	return new Promise((res,rej)=>{
		if (!('indexedDB' in window)) return rej(new Error('no idb'));
		const r = indexedDB.open(DB_NAME, DB_VERSION);
		r.onupgradeneeded = e => { const db = e.target.result; if (!db.objectStoreNames.contains(STORE_BOOKS)) db.createObjectStore(STORE_BOOKS,{ keyPath:'id' }); if (!db.objectStoreNames.contains(STORE_FILES)) db.createObjectStore(STORE_FILES,{ keyPath:'id' }) };
		r.onsuccess = e => res(e.target.result);
		r.onerror = e => rej(e.target.error);
	});
}

// Check session/local storage for login token (login page sets one)
function checkLogin(){ if (localStorage.getItem('elib_logged') || sessionStorage.getItem('elib_logged')){ isLoggedIn = true; if (logoutBtn) logoutBtn.style.display = 'inline-block'; return true } isLoggedIn = false; if (logoutBtn) logoutBtn.style.display = 'none'; return false }

// logout behavior: clear both session/local markers and redirect to login page
if (logoutBtn){ logoutBtn.addEventListener('click', ()=>{ if (!confirm('Keluar dari E-Library?')) return; localStorage.removeItem('elib_logged'); sessionStorage.removeItem('elib_logged'); window.location = './login.html'; }) }

// Immediately ensure user is logged in or redirect to login
if (!checkLogin()){ window.location = './login.html'; }


async function idbPut(store, val){ const db = await openIndexedDB(); return new Promise((res,rej)=>{ const tx = db.transaction(store,'readwrite'); tx.objectStore(store).put(val); tx.oncomplete = ()=>res(); tx.onerror = ()=>rej(tx.error); }) }
async function idbGet(store, key){ const db = await openIndexedDB(); return new Promise((res,rej)=>{ const tx = db.transaction(store,'readonly'); const r = tx.objectStore(store).get(key); r.onsuccess = ()=>res(r.result); r.onerror = ()=>rej(r.error); }) }
async function idbGetAll(store){ const db = await openIndexedDB(); return new Promise((res,rej)=>{ const tx = db.transaction(store,'readonly'); const r = tx.objectStore(store).getAll(); r.onsuccess = ()=>res(r.result); r.onerror = ()=>rej(r.error); }) }
async function idbDelete(store, key){ const db = await openIndexedDB(); return new Promise((res,rej)=>{ const tx = db.transaction(store,'readwrite'); tx.objectStore(store).delete(key); tx.oncomplete = ()=>res(); tx.onerror = ()=>rej(tx.error); }) }

async function migrateLocalStorage(){ try{ const raw = localStorage.getItem('elib_books_v1'); if (!raw) return; const arr = JSON.parse(raw); if (!Array.isArray(arr)) return; for (const b of arr.reverse()){ const id = b.id || Date.now(); await idbPut(STORE_BOOKS,{ id, title:b.title||'Untitled', author:b.author||'', year:b.year||null, genre:b.genre||'', description:b.description||'', file:b.file||null }); } localStorage.removeItem('elib_books_v1'); console.log('migrated'); }catch(e){} }

async function loadBooks(){ try{ await migrateLocalStorage(); await seedPublicDomainMerge(); const arr = await idbGetAll(STORE_BOOKS); booksCache = (arr||[]).sort((a,b)=>b.id - a.id); setStatus('Bekerja secara lokal (IndexedDB).','#16a34a'); render(); }catch(e){ setStatus('IndexedDB tidak tersedia', '#b45309'); booksCache = []; render(); } }

function updateFavCount(){ if (!favBadge) return; const c = booksCache.filter(b=>b.fav).length; favBadge.textContent = String(c); favBadge.style.display = c? 'inline-flex':'none'; }

async function seedPublicDomainMerge(){ if (skipAutoSeed) return; try{ const existing = await idbGetAll(STORE_BOOKS) || []; const keys = new Set(existing.map(b=>((b.title||'').toLowerCase()+'|'+(b.author||'').toLowerCase())));
		try{ const resp = await fetch('./seeds/public_domain_seeds.json'); if (!resp.ok) throw new Error('no'); const seeds = await resp.json(); let idBase = Date.now(); let added=0; for (const s of seeds){ const key = ((s.title||'').toLowerCase()+'|'+(s.author||'').toLowerCase()); if (keys.has(key)) continue; idBase+=1; const fileLink = s.file || (`https://www.gutenberg.org/ebooks/search/?query=${encodeURIComponent((s.title||'')+' '+(s.author||''))}`); const rec = { id:idBase, title:s.title, author:s.author, year:s.year||null, genre:s.genre||'', description:s.description||'', file:fileLink, coverUrl:s.coverUrl||null }; await idbPut(STORE_BOOKS, rec); keys.add(key); added++; } if (added) console.log('Added seeds',added); }catch(e){ console.log('no seeds') }
	}catch(e){ console.warn(e) } }

async function saveBookLocal(book, fileBlob){ if (fileBlob){ const fileId = 'f'+Date.now(); await idbPut(STORE_FILES, { id:fileId, name:fileBlob.name||'file.pdf', blob:fileBlob }); book.fileId = fileId; book.file = fileId; } await idbPut(STORE_BOOKS, book); }

async function deleteBookLocal(id){ const book = await idbGet(STORE_BOOKS,id); if (!book) return; if (book.fileId) { await idbDelete(STORE_FILES, book.fileId); const u = urlCache.get(book.fileId); if (u){ URL.revokeObjectURL(u); urlCache.delete(book.fileId) } } if (book.coverId){ await idbDelete(STORE_FILES, book.coverId); const u2 = urlCache.get(book.coverId); if (u2){ URL.revokeObjectURL(u2); urlCache.delete(book.coverId) } } await idbDelete(STORE_BOOKS,id); }

async function getFileUrl(fileId){ if (!fileId) return null; if (urlCache.has(fileId)) return urlCache.get(fileId); try{ const rec = await idbGet(STORE_FILES,fileId); if (!rec || !rec.blob) return null; const obj = URL.createObjectURL(rec.blob); urlCache.set(fileId,obj); return obj; }catch(e){ return null } }

function teaser(text, n=120){ if (!text) return ''; return text.length>n? text.slice(0,n).trim()+'...': text }

// simple debounce helper for input events
function debounce(fn, wait=200){ let t = null; return (...args)=>{ if (t) clearTimeout(t); t = setTimeout(()=>{ t=null; fn(...args) }, wait); } }

function render(){
	booksGrid.innerHTML = '';
	const q = (search && search.value? search.value.trim().toLowerCase() : '');
	const tokens = q? q.split(/\s+/).filter(Boolean) : [];

	// match any book where ALL tokens appear in any of these fields
	const list = booksCache.filter(b => {
		if (!tokens.length) return true;
		return tokens.every(tok => {
			const inTitle = (b.title||'').toLowerCase().includes(tok);
			const inAuthor = (b.author||'').toLowerCase().includes(tok);
			const inGenre = (b.genre||'').toLowerCase().includes(tok);
			const inDesc = (b.description||'').toLowerCase().includes(tok);
			const inYear = (b.year? String(b.year) : '').toLowerCase().includes(tok);
			const inFile = (b.file? String(b.file) : '').toLowerCase().includes(tok);
			const inFileId = (b.fileId? String(b.fileId) : '').toLowerCase().includes(tok);
			const inCover = (b.coverUrl? String(b.coverUrl) : '').toLowerCase().includes(tok);
			const inId = (b.id? String(b.id) : '').includes(tok);
			return inTitle || inAuthor || inGenre || inDesc || inYear || inFile || inFileId || inCover || inId;
		})
	});

	// apply favorites filter if active
	const filtered = showOnlyFavs ? list.filter(b => b.fav) : list;
	if (!filtered.length){ emptyEl.style.display='block'; return } else emptyEl.style.display='none';

	for (const b of filtered){
		const el = document.createElement('article'); el.className='card'; el.setAttribute('data-id', String(b.id));
		const hasExternal = b.file && /^https?:\/\//i.test(b.file);
		const downloadHtml = hasExternal? `<a class="btn ext-download" data-url="${escapeHtml(b.file)}" href="#">Download</a>` : (b.fileId? `<a class="btn" data-fileid="${b.fileId}" href="#">Download</a>` : '');
		const coverHtml = b.coverUrl? `<img class="cover" src="${escapeHtml(b.coverUrl)}" alt="cover">` : (b.coverId? `<img class="cover" data-coverid="${b.coverId}" src="" alt="cover">` : `<div class="cover"></div>`);
		const favHtml = `<div class="fav-wrap"><span class="${b.fav? 'star fav':'star'}" data-action="fav" data-id="${b.id}" title="Favorit">★</span></div>`;
		el.innerHTML = `${favHtml}<div class="card-inner">${coverHtml}<div class="card-content"><h3>${escapeHtml(b.title)}</h3><div class="meta">${escapeHtml(b.author||'')} ${b.year? '• '+escapeHtml(String(b.year)) : ''} ${b.genre? '• <span class="tag">'+escapeHtml(b.genre)+'</span>':''}</div><div class="desc">${escapeHtml(teaser(b.description,100))}</div><div class="actions small">${downloadHtml}<button class="btn" data-id="${b.id}" data-action="delete">Hapus</button></div></div></div>`;
		booksGrid.appendChild(el);
	}

	// bind blob download
	booksGrid.querySelectorAll('a[data-fileid]').forEach(a=>{ a.addEventListener('click', async e=>{ e.preventDefault(); if (!isLoggedIn){ if (loginGate) loginGate.style.display = 'flex'; return; } const id = a.getAttribute('data-fileid'); const url = await getFileUrl(id); if (!url) return alert('File tidak tersedia'); const rec = await idbGet(STORE_FILES, id); const name = (rec&&rec.name)||'ebook.pdf'; const link = document.createElement('a'); link.href = url; link.download = name; document.body.appendChild(link); link.click(); link.remove(); }) })


	// external download handlers
	booksGrid.querySelectorAll('a.ext-download').forEach(a=>{ a.addEventListener('click', async e=>{ e.preventDefault(); if (!isLoggedIn){ if (loginGate) loginGate.style.display = 'flex'; return; } const url = a.getAttribute('data-url'); try{ await tryDirectDownload(url); }catch(err){ window.open(url,'_blank','noopener') } }) })

	// cover blobs
	booksGrid.querySelectorAll('img[data-coverid]').forEach(async img=>{ const cid = img.getAttribute('data-coverid'); const u = await getFileUrl(cid); if (u) img.src = u; })
}

// click handlers for delete
booksGrid.addEventListener('click', async e=>{
	const btn = e.target.closest('button');
	const star = e.target.closest('.star');
	const card = e.target.closest('.card');
	// delete action
	if (btn && btn.getAttribute('data-action')==='delete'){
		const id = Number(btn.getAttribute('data-id'));
		if (!confirm('Hapus buku ini?')) return;
		try{ await deleteBookLocal(id); await loadBooks(); }catch(err){ alert('Gagal menghapus') }
		return;
	}

	// favorite star toggle
	if (star && star.getAttribute('data-action')==='fav'){
		const id = Number(star.getAttribute('data-id'));
		const book = booksCache.find(b=>b.id===id);
		if (!book) return;
		book.fav = !book.fav;
		try{ await idbPut(STORE_BOOKS, book); }catch(e){ console.error('fav save',e) }
		// animate star briefly
		star.classList.remove('pop');
		void star.offsetWidth;
		star.classList.add('pop');
		render();
		showToast(book.fav? 'Ditandai favorit' : 'Dihapus dari favorit');
		return;
	}

	// open detail when clicking a card
	if (card){
		const idAttr = card.getAttribute('data-id'); if (!idAttr) return;
		const bookId = Number(idAttr);
		const book = booksCache.find(b => b.id === bookId);
		if (!book) return;

		const dm = document.getElementById('detailModal');
		const dt = document.getElementById('detailTitle');
		const da = document.getElementById('detailAuthor');
		const dy = document.getElementById('detailYear');
		const dd = document.getElementById('detailDesc');
		const dc = document.getElementById('detailCover');
		const dg = document.getElementById('detailGenre');
		const dl = document.getElementById('detailDownload');

		dt.textContent = book.title || '';
		da.textContent = book.author || '';
		dy.textContent = book.year? '• '+String(book.year):'';
		dd.textContent = book.description||'';
		dg.textContent = book.genre||'';

		if (book.coverUrl){
			dc.src = book.coverUrl; dc.style.display = 'block';
		} else if (book.coverId){
			const u = await getFileUrl(book.coverId);
			dc.src = u||''; dc.style.display = u? 'block':'none';
		} else dc.style.display = 'none';

			// Download behavior: local blob or try direct-download for external links
			dl.style.display = 'none'; dl.onclick = null; dl.removeAttribute('download'); dl.href = '#';
			if (book.file && /^https?:\/\//i.test(book.file)){
				dl.style.display = 'inline-block'; dl.onclick = async (ev)=>{ ev.preventDefault(); try{ await tryDirectDownload(book.file); }catch(err){ window.open(book.file,'_blank','noopener') } };
			} else if (book.fileId){
				const u2 = await getFileUrl(book.fileId);
				if (u2){ dl.style.display = 'inline-block'; dl.href = u2; const rec = await idbGet(STORE_FILES, book.fileId); dl.download = (rec&&rec.name)||'ebook.pdf'; }
			}

		dm.setAttribute('aria-hidden','false'); document.body.style.overflow='hidden';
	}
});

// detail modal close
const detailClose = document.getElementById('detailClose'); const detailCloseBtn = document.getElementById('detailCloseBtn'); if (detailClose) detailClose.addEventListener('click', ()=>{ document.getElementById('detailModal').setAttribute('aria-hidden','true'); document.body.style.overflow='auto'; }); if (detailCloseBtn) detailCloseBtn.addEventListener('click', ()=>{ document.getElementById('detailModal').setAttribute('aria-hidden','true'); document.body.style.overflow='auto'; }); document.addEventListener('keydown', e=>{ if (e.key==='Escape'){ const dm = document.getElementById('detailModal'); if (dm && dm.getAttribute('aria-hidden')==='false'){ dm.setAttribute('aria-hidden','true'); document.body.style.overflow='auto'; } } })

// add book modal events
addBtn.addEventListener('click', ()=>{ modal.setAttribute('aria-hidden','false'); document.body.style.overflow='hidden'; }); if (closeModal) closeModal.addEventListener('click', ()=>{ modal.setAttribute('aria-hidden','true'); form.reset(); document.body.style.overflow='auto'; }); if (cancelBtn) cancelBtn.addEventListener('click', ()=>{ modal.setAttribute('aria-hidden','true'); form.reset(); document.body.style.overflow='auto'; }); modal.addEventListener('click', e=>{ if (e.target===modal) { modal.setAttribute('aria-hidden','true'); form.reset(); document.body.style.overflow='auto'; } })

// preview logic: cover and file
const coverPreviewImg = qs('#coverPreview'); const coverUrlInput = qs('#coverUrl'); const coverFileInput = qs('#coverFile'); const fileInput = qs('#fileInput'); const fileUrlInput = qs('#fileUrl'); const fileInfo = qs('#fileInfo');

function resetPreview(){ if (coverPreviewImg) { coverPreviewImg.src=''; coverPreviewImg.style.display='none' } if (fileInfo) fileInfo.textContent='Tidak ada file terpilih'; }

if (coverUrlInput){ coverUrlInput.addEventListener('input', ()=>{ const v = coverUrlInput.value.trim(); if (!v){ if (coverPreviewImg) { coverPreviewImg.src=''; coverPreviewImg.style.display='none' } return } if (coverPreviewImg){ coverPreviewImg.src = v; coverPreviewImg.style.display = 'block' } }); }
if (coverFileInput){ coverFileInput.addEventListener('change', ()=>{ const f = coverFileInput.files && coverFileInput.files[0]; if (!f){ if (coverPreviewImg) { coverPreviewImg.src=''; coverPreviewImg.style.display='none' } return } const reader = new FileReader(); reader.onload = ()=>{ if (coverPreviewImg){ coverPreviewImg.src = reader.result; coverPreviewImg.style.display='block' } }; reader.readAsDataURL(f); }); }

if (fileInput){ fileInput.addEventListener('change', ()=>{ const f = fileInput.files && fileInput.files[0]; if (!f){ if (fileInfo) fileInfo.textContent='Tidak ada file terpilih'; return } if (fileInfo) fileInfo.textContent = `${f.name} — ${Math.round(f.size/1024)} KB`; }); }
if (fileUrlInput){ fileUrlInput.addEventListener('input', ()=>{ const v = fileUrlInput.value.trim(); if (!v){ if (fileInfo) fileInfo.textContent='Tidak ada file terpilih'; return } if (fileInfo) fileInfo.textContent = `URL: ${v}`; }); }

// clear previews when form reset/close
form.addEventListener('reset', ()=>{ setTimeout(()=> resetPreview(),50) }); if (closeModal){ closeModal.addEventListener('click', ()=> resetPreview()); } if (cancelBtn){ cancelBtn.addEventListener('click', ()=> resetPreview()); }

form.addEventListener('submit', async e=>{ e.preventDefault(); const fd = new FormData(form); const title = fd.get('title'); const author = fd.get('author'); const year = fd.get('year')? Number(fd.get('year')): null; const description = fd.get('description'); const file = fd.get('file'); const fileUrl = fd.get('fileUrl'); const coverUrl = fd.get('coverUrl'); const coverFile = fd.get('coverFile'); const genre = fd.get('genre'); if (!title) { alert('Judul wajib'); return } const id = Date.now(); const book = { id, title, author, year, description, genre, coverUrl: coverUrl||null, file: fileUrl||null };
	try{ if (coverFile && coverFile.size && coverFile instanceof File){ const coverId = 'c'+Date.now(); await idbPut(STORE_FILES,{ id:coverId, name:coverFile.name||'cover.jpg', blob:coverFile }); book.coverId = coverId; }
		if (file && file.size && file instanceof File){ await saveBookLocal(book, file); } else { await idbPut(STORE_BOOKS, book); }
		await loadBooks(); modal.setAttribute('aria-hidden','true'); form.reset(); document.body.style.overflow='auto'; }catch(err){ console.error(err); alert('Gagal menyimpan buku'); }
});

// clear all
async function clearAllBooks(){ if (!confirm('Yakin ingin menghapus semua buku?')) return; try{ const db = await openIndexedDB(); const tx = db.transaction([STORE_BOOKS, STORE_FILES],'readwrite'); tx.objectStore(STORE_BOOKS).clear(); tx.objectStore(STORE_FILES).clear(); await new Promise((res,rej)=>{ tx.oncomplete = res; tx.onerror = ()=>rej(tx.error); }); skipAutoSeed = true; booksCache = []; render(); setStatus('Semua buku telah dihapus','#b91c1c'); }catch(e){ console.error(e); alert('Gagal menghapus semua buku'); } }
const clearBtn = document.getElementById('clearBtn'); if (clearBtn) clearBtn.addEventListener('click', ()=> clearAllBooks());

// theme toggle
function setTheme(t){ document.documentElement.setAttribute('data-theme', t); localStorage.setItem('elib_theme', t); themeToggle.textContent = t==='dark'? 'Mode Terang':'Mode Gelap'; }
themeToggle.addEventListener('click', ()=>{ const cur = document.documentElement.getAttribute('data-theme')||'light'; setTheme(cur==='light'?'dark':'light'); }); const saved = localStorage.getItem('elib_theme')||'light'; setTheme(saved);

// wire search input with debounce
if (search){ const deb = debounce(()=>{ render(); }, 200); search.addEventListener('input', deb); }

// mobile hamburger menu wiring
const hamburger = document.getElementById('hamburger'); const mobileMenu = document.getElementById('mobileMenu'); const mTheme = document.getElementById('mTheme'); const mAdd = document.getElementById('mAdd'); const mClear = document.getElementById('mClear');
if (hamburger && mobileMenu){ hamburger.addEventListener('click', ()=>{ const hidden = mobileMenu.getAttribute('aria-hidden')==='true'; mobileMenu.setAttribute('aria-hidden', hidden? 'false':'true'); mobileMenu.style.display = hidden? 'block':'none'; });
	// forward mobile menu actions
	if (mTheme) mTheme.addEventListener('click', ()=>{ themeToggle.click(); mobileMenu.setAttribute('aria-hidden','true'); mobileMenu.style.display='none'; });
	const mFav = document.getElementById('mFav');
	if (mFav) mFav.addEventListener('click', ()=>{ // toggle favorites filter with animation
		showOnlyFavs = !showOnlyFavs; updateFavButtons(); animateFavoritesToggle(()=> render()); mobileMenu.setAttribute('aria-hidden','true'); mobileMenu.style.display='none';
	});
	if (mAdd) mAdd.addEventListener('click', ()=>{ addBtn.click(); mobileMenu.setAttribute('aria-hidden','true'); mobileMenu.style.display='none'; });
	if (mClear) mClear.addEventListener('click', ()=>{ clearBtn.click(); mobileMenu.setAttribute('aria-hidden','true'); mobileMenu.style.display='none'; });
}

// favorite header toggle wiring
if (favToggle){ favToggle.addEventListener('click', ()=>{ showOnlyFavs = !showOnlyFavs; updateFavButtons(); animateFavoritesToggle(()=> render()); }); }

function updateFavButtons(){ if (favToggle){ favToggle.textContent = showOnlyFavs? 'Semua':'Favorit'; favToggle.classList.toggle('active', showOnlyFavs); } const mFavBtn = document.getElementById('mFav'); if (mFavBtn){ mFavBtn.textContent = showOnlyFavs? 'Tampilkan Semua':'Favorit'; } }

// helpers: try direct download (simple heuristics)
async function tryDirectDownload(pageUrl){ try{ const u = new URL(pageUrl); if (u.hostname.includes('gutenberg.org')){ if (u.pathname.startsWith('/ebooks/search')) throw new Error('search'); const resp = await fetch(pageUrl); const html = await resp.text(); const m = html.match(/href="(https?:\/\/www\.gutenberg\.org\/files\/\d+\/\d+\.pdf)"/i); if (m && m[1]){ const pdfUrl = m[1]; const bin = await fetch(pdfUrl); if (!bin.ok) throw new Error('pdf failed'); const blob = await bin.blob(); const a = document.createElement('a'); const obj = URL.createObjectURL(blob); a.href = obj; a.download = (pdfUrl.split('/').pop())||'ebook.pdf'; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(obj); return; } throw new Error('no-pdf'); }
		const head = await fetch(pageUrl, { method:'HEAD' }); const ct = head.headers.get('content-type')||''; if (ct.includes('pdf')){ const r = await fetch(pageUrl); const blob = await r.blob(); const a = document.createElement('a'); const obj = URL.createObjectURL(blob); a.href = obj; a.download = (pageUrl.split('/').pop())||'ebook.pdf'; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(obj); return; }
		throw new Error('not-direct'); }catch(err){ throw err } }

// init
(async ()=>{ document.getElementById('year').textContent = new Date().getFullYear(); setStatus('Bekerja secara lokal (IndexedDB).','#16a34a'); await loadBooks(); })();

