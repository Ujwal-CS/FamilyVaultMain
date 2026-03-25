document.addEventListener('DOMContentLoaded', () => {
  const STORAGE_KEYS = {
    memories: 'familyVaultMemories',
    importantInfo: 'familyVaultImportantInfo',
    finances: 'familyVaultFinances',
  };

  const memoryState = {
    items: [],
    editingId: null,
  };

  const importantInfoState = {
    items: [],
    editingId: null,
  };

  const financeState = {
    items: [],
    editingId: null,
  };

  const memoriesGrid = document.getElementById('memoriesGrid');
  const addMemoryEntryBtn = document.getElementById('addMemoryEntryBtn');
  const memoryEntryModal = document.getElementById('memoryEntryModal');
  const memoryEntryForm = document.getElementById('memoryEntryForm');
  const cancelMemoryEntryBtn = document.getElementById('cancelMemoryEntry');
  const memoryModalTitle = document.getElementById('memoryModalTitle');
  const memoryTitleInput = document.getElementById('memoryTitle');
  const memoryYearInput = document.getElementById('memoryYear');
  const memoryContentInput = document.getElementById('memoryContent');
  const memoryEntryError = document.getElementById('memoryEntryError');

  const importantInfoGrid = document.getElementById('importantInfoGrid');
  const addImportantInfoBtn = document.getElementById('addImportantInfoBtn');
  const importantInfoModal = document.getElementById('importantInfoModal');
  const importantInfoForm = document.getElementById('importantInfoForm');
  const cancelImportantInfoBtn = document.getElementById('cancelImportantInfo');
  const importantInfoModalTitle = document.getElementById('importantInfoModalTitle');
  const importantInfoTitleInput = document.getElementById('importantInfoTitle');
  const importantInfoCategoryInput = document.getElementById('importantInfoCategory');
  const importantInfoValueInput = document.getElementById('importantInfoValue');
  const importantInfoNotesInput = document.getElementById('importantInfoNotes');
  const importantInfoError = document.getElementById('importantInfoError');

  const financesGrid = document.getElementById('financesGrid');
  const addFinanceEntryBtn = document.getElementById('addFinanceEntryBtn');
  const financeEntryModal = document.getElementById('financeEntryModal');
  const financeEntryForm = document.getElementById('financeEntryForm');
  const cancelFinanceEntryBtn = document.getElementById('cancelFinanceEntry');
  const financeModalTitle = document.getElementById('financeModalTitle');
  const financeTitleInput = document.getElementById('financeTitle');
  const financeCategoryInput = document.getElementById('financeCategory');
  const financeAmountInput = document.getElementById('financeAmount');
  const financeNotesInput = document.getElementById('financeNotes');
  const financeEntryError = document.getElementById('financeEntryError');
  const financeAssetsTotal = document.getElementById('financeAssetsTotal');
  const financeLiabilitiesTotal = document.getElementById('financeLiabilitiesTotal');
  const financeNetWorthTotal = document.getElementById('financeNetWorthTotal');

  function generateId(prefix) {
    return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function readItems(key) {
    try {
      const raw = localStorage.getItem(key);
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function writeItems(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      console.warn(`Unable to persist ${key}.`, error);
    }
  }

  function loadExtrasState() {
    memoryState.items = readItems(STORAGE_KEYS.memories);
    importantInfoState.items = readItems(STORAGE_KEYS.importantInfo);
    financeState.items = readItems(STORAGE_KEYS.finances);
  }

  function openMemoryEditor(memoryId = null) {
    memoryState.editingId = memoryId;
    const memory = memoryState.items.find(item => item.id === memoryId);
    if (memoryModalTitle) memoryModalTitle.textContent = memory ? 'Edit Memory' : 'Add Memory';
    if (memoryEntryError) memoryEntryError.textContent = '';
    memoryEntryForm?.reset();
    if (memoryTitleInput) memoryTitleInput.value = memory?.title || '';
    if (memoryYearInput) memoryYearInput.value = memory?.year || '';
    if (memoryContentInput) memoryContentInput.value = memory?.content || '';
    memoryEntryModal?.classList.remove('hidden');
  }

  function closeMemoryEditor() {
    memoryState.editingId = null;
    memoryEntryModal?.classList.add('hidden');
    memoryEntryForm?.reset();
    if (memoryEntryError) memoryEntryError.textContent = '';
    if (memoryModalTitle) memoryModalTitle.textContent = 'Add Memory';
  }

  function renderMemories() {
    if (!memoriesGrid) return;
    memoriesGrid.innerHTML = '';

    if (memoryState.items.length === 0) {
      const emptyState = document.createElement('div');
      emptyState.className = 'card';
      emptyState.style.maxWidth = '460px';
      emptyState.textContent = 'No memories yet. Add a written memory to keep stories and moments safe.';
      memoriesGrid.appendChild(emptyState);
      return;
    }

    [...memoryState.items]
      .sort((a, b) => Number(b.year || 0) - Number(a.year || 0))
      .forEach(memory => {
        const card = document.createElement('div');
        card.className = 'card';
        card.style.width = '280px';
        card.style.position = 'relative';
        card.innerHTML = `
          <button class="delete-member-btn" type="button" title="Delete Memory">&times;</button>
          <div style="font-weight:600; margin-bottom:8px;">${escapeHtml(memory.title)}</div>
          <div style="color:#888; margin-bottom:8px;">${escapeHtml(memory.year || 'Written memory')}</div>
          <div style="white-space:pre-line; color:#334155;">${escapeHtml(memory.content)}</div>
          <div class="member-card-actions" style="margin-top:16px;">
            <button class="btn btn-secondary memory-edit-btn" type="button">Edit Memory</button>
          </div>
        `;
        card.querySelector('.memory-edit-btn')?.addEventListener('click', () => openMemoryEditor(memory.id));
        card.querySelector('.delete-member-btn')?.addEventListener('click', () => {
          memoryState.items = memoryState.items.filter(item => item.id !== memory.id);
          writeItems(STORAGE_KEYS.memories, memoryState.items);
          renderMemories();
        });
        memoriesGrid.appendChild(card);
      });
  }

  function openImportantInfoEditor(infoId = null) {
    importantInfoState.editingId = infoId;
    const item = importantInfoState.items.find(entry => entry.id === infoId);
    if (importantInfoModalTitle) importantInfoModalTitle.textContent = item ? 'Edit Important Info' : 'Add Important Info';
    if (importantInfoError) importantInfoError.textContent = '';
    importantInfoForm?.reset();
    if (importantInfoTitleInput) importantInfoTitleInput.value = item?.title || '';
    if (importantInfoCategoryInput) importantInfoCategoryInput.value = item?.category || '';
    if (importantInfoValueInput) importantInfoValueInput.value = item?.value || '';
    if (importantInfoNotesInput) importantInfoNotesInput.value = item?.notes || '';
    importantInfoModal?.classList.remove('hidden');
  }

  function closeImportantInfoEditor() {
    importantInfoState.editingId = null;
    importantInfoModal?.classList.add('hidden');
    importantInfoForm?.reset();
    if (importantInfoError) importantInfoError.textContent = '';
    if (importantInfoModalTitle) importantInfoModalTitle.textContent = 'Add Important Info';
  }

  function renderImportantInfo() {
    if (!importantInfoGrid) return;
    importantInfoGrid.innerHTML = '';

    if (importantInfoState.items.length === 0) {
      const emptyState = document.createElement('div');
      emptyState.className = 'card';
      emptyState.style.maxWidth = '460px';
      emptyState.textContent = 'No important information saved yet. Add passwords, IDs, and other key references here.';
      importantInfoGrid.appendChild(emptyState);
      return;
    }

    [...importantInfoState.items]
      .sort((a, b) => a.category.localeCompare(b.category) || a.title.localeCompare(b.title))
      .forEach(item => {
        const card = document.createElement('div');
        card.className = 'card';
        card.style.width = '280px';
        card.style.position = 'relative';
        card.innerHTML = `
          <button class="delete-member-btn" type="button" title="Delete Record">&times;</button>
          <div style="font-weight:600; margin-bottom:8px;">${escapeHtml(item.title)}</div>
          <div style="color:#4a6fa5; margin-bottom:8px; text-transform:capitalize;">${escapeHtml(item.category.replaceAll('-', ' '))}</div>
          <div style="font-family:monospace; margin-bottom:8px; word-break:break-word;">${escapeHtml(item.value)}</div>
          <div style="white-space:pre-line; color:#475569;">${escapeHtml(item.notes || 'No notes added.')}</div>
          <div class="member-card-actions" style="margin-top:16px;">
            <button class="btn btn-secondary important-info-edit-btn" type="button">Edit Info</button>
          </div>
        `;
        card.querySelector('.important-info-edit-btn')?.addEventListener('click', () => openImportantInfoEditor(item.id));
        card.querySelector('.delete-member-btn')?.addEventListener('click', () => {
          importantInfoState.items = importantInfoState.items.filter(entry => entry.id !== item.id);
          writeItems(STORAGE_KEYS.importantInfo, importantInfoState.items);
          renderImportantInfo();
        });
        importantInfoGrid.appendChild(card);
      });
  }

  function formatCurrency(amount) {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(amount || 0));
  }

  function openFinanceEditor(financeId = null) {
    financeState.editingId = financeId;
    const entry = financeState.items.find(item => item.id === financeId);
    if (financeModalTitle) financeModalTitle.textContent = entry ? 'Edit Financial Record' : 'Add Financial Record';
    if (financeEntryError) financeEntryError.textContent = '';
    financeEntryForm?.reset();
    if (financeTitleInput) financeTitleInput.value = entry?.title || '';
    if (financeCategoryInput) financeCategoryInput.value = entry?.category || '';
    if (financeAmountInput) financeAmountInput.value = entry?.amount ?? '';
    if (financeNotesInput) financeNotesInput.value = entry?.notes || '';
    financeEntryModal?.classList.remove('hidden');
  }

  function closeFinanceEditor() {
    financeState.editingId = null;
    financeEntryModal?.classList.add('hidden');
    financeEntryForm?.reset();
    if (financeEntryError) financeEntryError.textContent = '';
    if (financeModalTitle) financeModalTitle.textContent = 'Add Financial Record';
  }

  function renderFinances() {
    if (!financesGrid) return;
    financesGrid.innerHTML = '';

    const assets = financeState.items
      .filter(entry => ['asset', 'investment'].includes(entry.category))
      .reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
    const liabilities = financeState.items
      .filter(entry => ['liability', 'debt'].includes(entry.category))
      .reduce((sum, entry) => sum + Number(entry.amount || 0), 0);

    if (financeAssetsTotal) financeAssetsTotal.textContent = formatCurrency(assets);
    if (financeLiabilitiesTotal) financeLiabilitiesTotal.textContent = formatCurrency(liabilities);
    if (financeNetWorthTotal) financeNetWorthTotal.textContent = formatCurrency(assets - liabilities);

    if (financeState.items.length === 0) {
      const emptyState = document.createElement('div');
      emptyState.className = 'card';
      emptyState.style.maxWidth = '460px';
      emptyState.textContent = 'No financial records yet. Add assets, liabilities, debts, and other important items here.';
      financesGrid.appendChild(emptyState);
      return;
    }

    [...financeState.items]
      .sort((a, b) => a.category.localeCompare(b.category) || a.title.localeCompare(b.title))
      .forEach(entry => {
        const card = document.createElement('div');
        card.className = 'card';
        card.style.width = '260px';
        card.style.position = 'relative';
        card.innerHTML = `
          <button class="delete-member-btn" type="button" title="Delete Record">&times;</button>
          <div style="font-weight:600; margin-bottom:8px;">${escapeHtml(entry.title)}</div>
          <div style="color:#4a6fa5; margin-bottom:8px; text-transform:capitalize;">${escapeHtml(entry.category)}</div>
          <div style="font-size:1.15rem; font-weight:600; margin-bottom:8px;">${escapeHtml(formatCurrency(entry.amount))}</div>
          <div style="white-space:pre-line; color:#475569;">${escapeHtml(entry.notes || 'No notes added.')}</div>
          <div class="member-card-actions" style="margin-top:16px;">
            <button class="btn btn-secondary finance-edit-btn" type="button">Edit Record</button>
          </div>
        `;
        card.querySelector('.finance-edit-btn')?.addEventListener('click', () => openFinanceEditor(entry.id));
        card.querySelector('.delete-member-btn')?.addEventListener('click', () => {
          financeState.items = financeState.items.filter(item => item.id !== entry.id);
          writeItems(STORAGE_KEYS.finances, financeState.items);
          renderFinances();
        });
        financesGrid.appendChild(card);
      });
  }

  addMemoryEntryBtn?.addEventListener('click', () => openMemoryEditor());
  cancelMemoryEntryBtn?.addEventListener('click', closeMemoryEditor);
  memoryEntryModal?.addEventListener('click', event => {
    if (event.target === memoryEntryModal) closeMemoryEditor();
  });
  memoryEntryForm?.addEventListener('submit', event => {
    event.preventDefault();
    const title = memoryTitleInput?.value.trim() || '';
    const year = Number(memoryYearInput?.value || 0);
    const content = memoryContentInput?.value.trim() || '';
    if (!title || !content) {
      if (memoryEntryError) memoryEntryError.textContent = 'Memory title and written memory are required.';
      return;
    }

    if (memoryState.editingId) {
      memoryState.items = memoryState.items.map(item => (
        item.id === memoryState.editingId ? { ...item, title, year: year || '', content } : item
      ));
    } else {
      memoryState.items.push({ id: generateId('memory'), title, year: year || '', content, createdAt: Date.now() });
    }
    writeItems(STORAGE_KEYS.memories, memoryState.items);
    renderMemories();
    closeMemoryEditor();
  });

  addImportantInfoBtn?.addEventListener('click', () => openImportantInfoEditor());
  cancelImportantInfoBtn?.addEventListener('click', closeImportantInfoEditor);
  importantInfoModal?.addEventListener('click', event => {
    if (event.target === importantInfoModal) closeImportantInfoEditor();
  });
  importantInfoForm?.addEventListener('submit', event => {
    event.preventDefault();
    const title = importantInfoTitleInput?.value.trim() || '';
    const category = importantInfoCategoryInput?.value || '';
    const value = importantInfoValueInput?.value.trim() || '';
    const notes = importantInfoNotesInput?.value.trim() || '';
    if (!title || !category || !value) {
      if (importantInfoError) importantInfoError.textContent = 'Title, type, and value are required.';
      return;
    }

    if (importantInfoState.editingId) {
      importantInfoState.items = importantInfoState.items.map(item => (
        item.id === importantInfoState.editingId ? { ...item, title, category, value, notes } : item
      ));
    } else {
      importantInfoState.items.push({ id: generateId('important'), title, category, value, notes, createdAt: Date.now() });
    }
    writeItems(STORAGE_KEYS.importantInfo, importantInfoState.items);
    renderImportantInfo();
    closeImportantInfoEditor();
  });

  addFinanceEntryBtn?.addEventListener('click', () => openFinanceEditor());
  cancelFinanceEntryBtn?.addEventListener('click', closeFinanceEditor);
  financeEntryModal?.addEventListener('click', event => {
    if (event.target === financeEntryModal) closeFinanceEditor();
  });
  financeEntryForm?.addEventListener('submit', event => {
    event.preventDefault();
    const title = financeTitleInput?.value.trim() || '';
    const category = financeCategoryInput?.value || '';
    const amount = Number(financeAmountInput?.value || 0);
    const notes = financeNotesInput?.value.trim() || '';
    if (!title || !category || !Number.isFinite(amount)) {
      if (financeEntryError) financeEntryError.textContent = 'Title, category, and amount are required.';
      return;
    }

    if (financeState.editingId) {
      financeState.items = financeState.items.map(item => (
        item.id === financeState.editingId ? { ...item, title, category, amount, notes } : item
      ));
    } else {
      financeState.items.push({ id: generateId('finance'), title, category, amount, notes, createdAt: Date.now() });
    }
    writeItems(STORAGE_KEYS.finances, financeState.items);
    renderFinances();
    closeFinanceEditor();
  });

  loadExtrasState();
  renderMemories();
  renderImportantInfo();
  renderFinances();
});
