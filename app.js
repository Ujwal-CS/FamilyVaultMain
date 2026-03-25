const STORAGE_KEYS = {
  members: 'familyVaultMembers',
  recipes: 'familyVaultRecipes',
  media: 'familyVaultMedia',
  memories: 'familyVaultMemories',
  timeline: 'familyVaultTimeline',
  finances: 'familyVaultFinances',
  capsules: 'familyVaultTimeCapsules',
};

const LEGACY_MEMBER_IDS = new Set(['member-john', 'member-sarah', 'member-alex']);
const LEGACY_RECIPE_IDS = new Set(['recipe-roast', 'recipe-pancakes']);
const LEGACY_TIMELINE_IDS = new Set(['event-1992', 'event-2015']);
const DEFAULT_AVATAR = 'https://ui-avatars.com/api/?name=Family+Member&background=EAF1FB&color=4A6FA5&size=128';

const DEFAULT_DATA = {
  members: [],
  recipes: [],
  media: [],
  memories: [],
  timeline: [],
  finances: [],
  capsules: [],
};

let state = {
  members: [],
  recipes: [],
  media: [],
  memories: [],
  timeline: [],
  finances: [],
  capsules: [],
};

let currentMediaIndex = 0;
let editingMemoryId = null;
let editingTimelineId = null;
let editingFinanceId = null;
let editingMemberId = null;
const memoryStorage = new Map();
let storageWarningShown = false;

function generateId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

function getStorage() {
  try {
    const probeKey = '__familyvault_probe__';
    localStorage.setItem(probeKey, '1');
    localStorage.removeItem(probeKey);
    return localStorage;
  } catch {
    return null;
  }
}

function readStorage(key, fallback) {
  try {
    const storage = getStorage();
    const raw = storage ? storage.getItem(key) : memoryStorage.get(key);
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return fallback.map(item => ({ ...item }));
    }
    return parsed.map(item => ({ ...item }));
  } catch {
    return fallback.map(item => ({ ...item }));
  }
}

function writeStorage(key, value) {
  const serialized = JSON.stringify(value);
  try {
    const storage = getStorage();
    if (storage) {
      storage.setItem(key, serialized);
    } else {
      memoryStorage.set(key, serialized);
    }
  } catch (error) {
    memoryStorage.set(key, serialized);
    if (!storageWarningShown) {
      storageWarningShown = true;
      console.warn('FamilyVault could not write to localStorage. Changes will still work for this tab.', error);
    }
  }
}

function normalizeMember(member) {
  return {
    ...member,
    id: member.id || generateId('member'),
    createdAt: member.createdAt || Date.now(),
    fatherId: member.fatherId || '',
    motherId: member.motherId || '',
    spouseId: member.spouseId || '',
  };
}

function normalizeItem(item, prefix) {
  return {
    ...item,
    id: item.id || generateId(prefix),
    createdAt: item.createdAt || Date.now(),
  };
}

function findMember(memberId) {
  return state.members.find(member => member.id === memberId) || null;
}

function getParentIds(member) {
  return [member.fatherId, member.motherId].filter(Boolean);
}

function getChildrenForFather(memberId) {
  return state.members.filter(member => member.fatherId === memberId);
}

function getChildrenForMother(memberId) {
  return state.members.filter(member => member.motherId === memberId);
}

function getMemberLabel(memberId) {
  return findMember(memberId)?.name || 'Unknown';
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function cleanMemberRelationships() {
  const validIds = new Set(state.members.map(member => member.id));
  state.members = state.members.map(member => {
    const fatherId = validIds.has(member.fatherId) && member.fatherId !== member.id ? member.fatherId : '';
    const motherId = validIds.has(member.motherId) && member.motherId !== member.id ? member.motherId : '';
    const spouseId = validIds.has(member.spouseId) && member.spouseId !== member.id ? member.spouseId : '';
    return { ...member, fatherId, motherId, spouseId };
  });

  state.members = state.members.map(member => {
    if (!member.spouseId) return member;
    const spouse = findMember(member.spouseId);
    if (!spouse || spouse.spouseId !== member.id) {
      return { ...member, spouseId: '' };
    }
    return member;
  });
}

function persistAll() {
  writeStorage(STORAGE_KEYS.members, state.members);
  writeStorage(STORAGE_KEYS.recipes, state.recipes);
  writeStorage(STORAGE_KEYS.media, state.media);
  writeStorage(STORAGE_KEYS.memories, state.memories);
  writeStorage(STORAGE_KEYS.timeline, state.timeline);
  writeStorage(STORAGE_KEYS.finances, state.finances);
  writeStorage(STORAGE_KEYS.capsules, state.capsules);
}

function loadState() {
  state.members = readStorage(STORAGE_KEYS.members, DEFAULT_DATA.members)
    .map(normalizeMember)
    .filter(member => !LEGACY_MEMBER_IDS.has(member.id));
  state.recipes = readStorage(STORAGE_KEYS.recipes, DEFAULT_DATA.recipes).map(recipe => {
    const normalized = normalizeItem(recipe, 'recipe');
    if (LEGACY_MEMBER_IDS.has(normalized.ownerId)) {
      normalized.ownerId = '';
    }
    return normalized;
  }).filter(recipe => !LEGACY_RECIPE_IDS.has(recipe.id));
  state.media = readStorage(STORAGE_KEYS.media, DEFAULT_DATA.media).map(media => normalizeItem(media, 'media'));
  state.memories = readStorage(STORAGE_KEYS.memories, DEFAULT_DATA.memories).map(memory => normalizeItem(memory, 'memory'));
  state.timeline = readStorage(STORAGE_KEYS.timeline, DEFAULT_DATA.timeline)
    .map(event => normalizeItem(event, 'timeline'))
    .filter(event => !LEGACY_TIMELINE_IDS.has(event.id));
  state.finances = readStorage(STORAGE_KEYS.finances, DEFAULT_DATA.finances).map(entry => normalizeItem(entry, 'finance'));
  state.capsules = readStorage(STORAGE_KEYS.capsules, DEFAULT_DATA.capsules).map(capsule => normalizeItem(capsule, 'capsule'));
  cleanMemberRelationships();
  persistAll();
}

function readImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) {
      resolve('');
      return;
    }
    if (!file.type.startsWith('image/')) {
      reject(new Error('Only image files are allowed.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = event => resolve(event.target?.result || '');
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

window.openModal = function openModal() {
  document.getElementById('addMemberModal')?.classList.remove('hidden');
};

window.closeModal = function closeModal() {
  document.getElementById('addMemberModal')?.classList.add('hidden');
};

document.addEventListener('DOMContentLoaded', () => {
  const navLinks = document.querySelectorAll('.nav-link');
  const pageSections = document.querySelectorAll('.page-section');
  const pageTitle = document.querySelector('.page-title');
  const logoutBtns = document.querySelectorAll('.logout-btn');

  const membersGrid = document.getElementById('membersGrid');
  const familyTreeCanvas = document.getElementById('familyTreeCanvas');
  const addMemberModal = document.getElementById('addMemberModal');
  const addMemberModalTitle = document.getElementById('addMemberModalTitle');
  const openAddMemberModalBtn = document.getElementById('openAddMemberModal');
  const cancelAddMemberBtn = document.getElementById('cancelAddMember');
  const addMemberForm = document.getElementById('addMemberForm');
  const addMemberError = document.getElementById('addMemberError');
  const memberNameInput = document.getElementById('memberName');
  const memberBirthYearInput = document.getElementById('memberBirthYear');
  const memberPhotoInput = document.getElementById('memberPhoto');
  const memberPhotoFileInput = document.getElementById('memberPhotoFile');
  const memberBioInput = document.getElementById('memberBio');
  const memberRoleInput = document.getElementById('memberRole');
  const memberFatherSelect = document.getElementById('memberFather');
  const memberMotherSelect = document.getElementById('memberMother');
  const memberPartnerSelect = document.getElementById('memberPartner');
  const memberFatherChildrenList = document.getElementById('memberFatherChildrenList');
  const memberMotherChildrenList = document.getElementById('memberMotherChildrenList');

  const recipesGrid = document.getElementById('recipesGrid');
  const openAddRecipePageBtn = document.getElementById('openAddRecipePage');
  const addRecipeForm = document.getElementById('addRecipeForm');
  const addRecipeError = document.getElementById('addRecipeError');
  const recipeOwnerSelect = document.getElementById('recipeOwner');

  const mediaGallery = document.getElementById('mediaGallery');
  const mediaUploadForm = document.getElementById('mediaUploadForm');
  const mediaFileInput = document.getElementById('mediaFileInput');
  const mediaFileBtn = document.getElementById('mediaFileBtn');
  const mediaFileName = document.getElementById('mediaFileName');
  const mediaModal = document.getElementById('mediaModal');
  const mediaModalImg = document.getElementById('mediaModalImg');
  const mediaModalPrev = document.getElementById('mediaModalPrev');
  const mediaModalNext = document.getElementById('mediaModalNext');
  const mediaModalClose = document.getElementById('mediaModalClose');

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

  const timelineContainer = document.getElementById('timelineEventsContainer');
  const addTimelineEventBtn = document.getElementById('addTimelineEventBtn');
  const timelineEventModal = document.getElementById('timelineEventModal');
  const timelineEventForm = document.getElementById('timelineEventForm');
  const cancelTimelineEventBtn = document.getElementById('cancelTimelineEvent');
  const timelineEventError = document.getElementById('timelineEventError');
  const timelineModalTitle = document.getElementById('timelineModalTitle');
  const timelineEventTitle = document.getElementById('timelineEventTitle');
  const timelineEventYear = document.getElementById('timelineEventYear');
  const timelineEventDesc = document.getElementById('timelineEventDesc');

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

  const timeCapsulesGrid = document.getElementById('timeCapsulesGrid');
  const createTimeCapsuleBtn = document.getElementById('createTimeCapsuleBtn');
  const timeCapsuleModal = document.getElementById('timeCapsuleModal');
  const timeCapsuleForm = document.getElementById('timeCapsuleForm');
  const cancelTimeCapsuleBtn = document.getElementById('cancelTimeCapsule');
  const timeCapsuleError = document.getElementById('timeCapsuleError');
  const capsuleTitle = document.getElementById('capsuleTitle');
  const capsuleUnlockDate = document.getElementById('capsuleUnlockDate');
  const capsuleMessage = document.getElementById('capsuleMessage');
  const capsuleImage = document.getElementById('capsuleImage');

  const dashboardMembersCount = document.getElementById('dashboardMembersCount');
  const dashboardRecipesCount = document.getElementById('dashboardRecipesCount');
  const dashboardMediaCount = document.getElementById('dashboardMediaCount');
  const dashboardActivityList = document.getElementById('dashboardActivityList');
  const dashboardFeaturedTitle = document.getElementById('dashboardFeaturedTitle');
  const dashboardFeaturedImage = document.getElementById('dashboardFeaturedImage');
  const dashboardFeaturedText = document.getElementById('dashboardFeaturedText');

  const searchInput = document.querySelector('#search .search-bar');
  const searchMembersResults = document.getElementById('searchMembersResults');
  const searchMemoriesResults = document.getElementById('searchMemoriesResults');
  const searchRecipesResults = document.getElementById('searchRecipesResults');
  const searchMediaResults = document.getElementById('searchMediaResults');

  const pageMap = {
    dashboard: { id: 'dashboard', title: 'Dashboard' },
    'family-tree': { id: 'family-tree', title: 'Family Tree' },
    members: { id: 'members', title: 'Members' },
    recipes: { id: 'recipes', title: 'Recipes' },
    media: { id: 'media', title: 'Media Gallery' },
    memories: { id: 'memories', title: 'Written Memories' },
    'important-info': { id: 'important-info', title: 'Important Information' },
    timeline: { id: 'timeline', title: 'Family Timeline' },
    finances: { id: 'finances', title: 'Finances' },
    'time-capsules': { id: 'time-capsules', title: 'Time Capsules' },
    search: { id: 'search', title: 'Search' },
    'add-recipe': { id: 'add-recipe', title: 'Add Recipe' },
    'add-member': { id: 'add-member', title: 'Add Member' },
    'member-profile': { id: 'member-profile', title: 'Member Profile' },
  };

  function showPage(page) {
    pageSections.forEach(section => section.classList.add('hidden'));
    const pageInfo = pageMap[page];
    if (!pageInfo) return;
    document.getElementById(pageInfo.id)?.classList.remove('hidden');
    if (pageTitle) pageTitle.textContent = pageInfo.title;
    navLinks.forEach(link => link.classList.toggle('active', link.dataset.page === page));
    if (page === 'family-tree') {
      requestAnimationFrame(renderFamilyTree);
    }
  }

  window.showPage = showPage;

  navLinks.forEach(link => link.addEventListener('click', () => showPage(link.dataset.page)));
  logoutBtns.forEach(btn => btn.addEventListener('click', () => alert('Logged out!')));

  function updateDashboardStats() {
    if (dashboardMembersCount) dashboardMembersCount.textContent = String(state.members.length);
    if (dashboardRecipesCount) dashboardRecipesCount.textContent = String(state.recipes.length);
    if (dashboardMediaCount) dashboardMediaCount.textContent = String(state.media.length);
  }

  function renderDashboard() {
    updateDashboardStats();

    if (dashboardActivityList) {
      const activityItems = [
        ...state.members.map(member => ({ label: `Added member ${member.name}`, createdAt: member.createdAt })),
        ...state.recipes.map(recipe => ({ label: `Saved recipe ${recipe.name}`, createdAt: recipe.createdAt })),
        ...state.media.map(media => ({ label: `Uploaded photo ${media.name || 'Family photo'}`, createdAt: media.createdAt })),
        ...state.memories.map(memory => ({ label: `Saved memory ${memory.title}`, createdAt: memory.createdAt })),
        ...state.timeline.map(eventItem => ({ label: `Added timeline event ${eventItem.title}`, createdAt: eventItem.createdAt })),
        ...state.finances.map(entry => ({ label: `Updated finance record ${entry.title}`, createdAt: entry.createdAt })),
        ...state.capsules.map(capsule => ({ label: `Created time capsule ${capsule.title}`, createdAt: capsule.createdAt })),
      ].sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)).slice(0, 4);

      dashboardActivityList.innerHTML = activityItems.length
        ? activityItems.map(item => `<li>${escapeHtml(item.label)}</li>`).join('')
        : '<li>Add members, recipes, photos, or timeline events to see recent activity.</li>';
    }

    if (dashboardFeaturedTitle && dashboardFeaturedImage && dashboardFeaturedText) {
      const latestPhoto = [...state.media].sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))[0];
      const latestMemory = [...state.memories].sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))[0];
      const latestTimeline = [...state.timeline].sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))[0];
      if (latestPhoto) {
        dashboardFeaturedTitle.textContent = latestPhoto.name || 'Latest family photo';
        dashboardFeaturedImage.src = latestPhoto.url;
        dashboardFeaturedImage.style.display = 'block';
        dashboardFeaturedText.textContent = 'Most recently uploaded photo from your media gallery.';
      } else if (latestMemory) {
        dashboardFeaturedTitle.textContent = latestMemory.title;
        dashboardFeaturedImage.style.display = 'none';
        dashboardFeaturedImage.removeAttribute('src');
        dashboardFeaturedText.textContent = latestMemory.content;
      } else if (latestTimeline) {
        dashboardFeaturedTitle.textContent = latestTimeline.title;
        dashboardFeaturedImage.style.display = 'none';
        dashboardFeaturedImage.removeAttribute('src');
        dashboardFeaturedText.textContent = latestTimeline.description;
      } else {
        dashboardFeaturedTitle.textContent = 'No featured memory yet';
        dashboardFeaturedImage.style.display = 'none';
        dashboardFeaturedImage.removeAttribute('src');
        dashboardFeaturedText.textContent = 'Add timeline moments or upload photos to see them featured here.';
      }
    }
  }

  function renderRecipeOwnerOptions() {
    if (!recipeOwnerSelect) return;
    const selectedValue = recipeOwnerSelect.value;
    recipeOwnerSelect.innerHTML = '<option value="">Select a family member</option>';
    state.members
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
      .forEach(member => {
        const option = document.createElement('option');
        option.value = member.id;
        option.textContent = member.name;
        recipeOwnerSelect.appendChild(option);
      });
    recipeOwnerSelect.value = state.members.some(member => member.id === selectedValue) ? selectedValue : '';
  }

  function renderRelationshipOptions(memberId = '') {
    const currentMemberId = editingMemberId || memberId;
    const selectConfigs = [
      { element: memberFatherSelect, emptyLabel: 'Select Father (optional)', value: memberId ? findMember(memberId)?.fatherId || '' : '' },
      { element: memberMotherSelect, emptyLabel: 'Select Mother (optional)', value: memberId ? findMember(memberId)?.motherId || '' : '' },
      { element: memberPartnerSelect, emptyLabel: 'Select Partner / Spouse (optional)', value: memberId ? findMember(memberId)?.spouseId || '' : '' },
    ];

    selectConfigs.forEach(({ element, emptyLabel, value }) => {
      if (!element) return;
      element.innerHTML = `<option value="">${emptyLabel}</option>`;
      state.members
        .filter(member => member.id !== currentMemberId)
        .sort((a, b) => a.name.localeCompare(b.name))
        .forEach(member => {
          const option = document.createElement('option');
          option.value = member.id;
          option.textContent = `${member.name} (${member.year})`;
          element.appendChild(option);
        });
      element.value = value;
    });
  }

  function renderChildCheckboxes(container, roleKey, memberId = '') {
    if (!container) return;
    container.innerHTML = '';

    const currentMemberId = editingMemberId || memberId;
    const candidates = state.members
      .filter(member => member.id !== currentMemberId)
      .sort((a, b) => a.year - b.year || a.name.localeCompare(b.name));

    if (candidates.length === 0) {
      container.innerHTML = '<div style="color:#7a8798; font-size:0.95rem;">Add other members first.</div>';
      return;
    }

    candidates.forEach(member => {
      const checked = currentMemberId && member[roleKey] === currentMemberId;
      const label = document.createElement('label');
      label.className = 'member-child-option';
      label.innerHTML = `
        <input type="checkbox" value="${escapeHtml(member.id)}" ${checked ? 'checked' : ''} />
        <span>${escapeHtml(member.name)} (${escapeHtml(member.year)})</span>
      `;
      container.appendChild(label);
    });
  }

  function getCheckedValues(container) {
    if (!container) return [];
    return Array.from(container.querySelectorAll('input[type="checkbox"]:checked')).map(input => input.value);
  }

  function getMemberSummaryLines(member) {
    const lines = [];
    if (member.role) lines.push(member.role);
    if (member.fatherId) lines.push(`Father: ${getMemberLabel(member.fatherId)}`);
    if (member.motherId) lines.push(`Mother: ${getMemberLabel(member.motherId)}`);
    if (member.spouseId) lines.push(`Partner: ${getMemberLabel(member.spouseId)}`);
    const fatherChildren = getChildrenForFather(member.id);
    const motherChildren = getChildrenForMother(member.id);
    if (fatherChildren.length > 0) lines.push(`Father of: ${fatherChildren.map(child => child.name).join(', ')}`);
    if (motherChildren.length > 0) lines.push(`Mother of: ${motherChildren.map(child => child.name).join(', ')}`);
    return lines;
  }

  function openMemberEditor(memberId = null) {
    editingMemberId = memberId;
    const member = memberId ? findMember(memberId) : null;
    if (addMemberModalTitle) addMemberModalTitle.textContent = member ? 'Edit Member' : 'Add Member';
    if (addMemberError) addMemberError.textContent = '';
    addMemberForm?.reset();
    if (addMemberForm) addMemberForm.dataset.existingPhoto = member?.photo || '';
    if (memberNameInput) memberNameInput.value = member?.name || '';
    if (memberBirthYearInput) memberBirthYearInput.value = member?.year || '';
    if (memberPhotoInput) {
      memberPhotoInput.value = member?.photo && !member.photo.startsWith('data:image/') ? member.photo : '';
    }
    if (memberBioInput) memberBioInput.value = member?.bio || '';
    if (memberRoleInput) memberRoleInput.value = member?.role || '';
    renderRelationshipOptions(memberId || '');
    renderChildCheckboxes(memberFatherChildrenList, 'fatherId', memberId || '');
    renderChildCheckboxes(memberMotherChildrenList, 'motherId', memberId || '');
    addMemberModal?.classList.remove('hidden');
  }

  function closeMemberEditor() {
    editingMemberId = null;
    addMemberModal?.classList.add('hidden');
    addMemberForm?.reset();
    if (addMemberForm) delete addMemberForm.dataset.existingPhoto;
    if (addMemberModalTitle) addMemberModalTitle.textContent = 'Add Member';
    if (addMemberError) addMemberError.textContent = '';
    renderRelationshipOptions();
    renderChildCheckboxes(memberFatherChildrenList, 'fatherId');
    renderChildCheckboxes(memberMotherChildrenList, 'motherId');
  }

  function saveSpouseLinks(memberId, spouseId) {
    state.members = state.members.map(member => {
      if (member.id === memberId) {
        return { ...member, spouseId };
      }
      if (member.spouseId === memberId && member.id !== spouseId) {
        return { ...member, spouseId: '' };
      }
      if (member.id === spouseId) {
        return { ...member, spouseId: memberId };
      }
      return member;
    });
  }

  function applyChildAssignments(memberId, fatherChildIds, motherChildIds) {
    const fatherSet = new Set(fatherChildIds);
    const motherSet = new Set(motherChildIds);
    state.members = state.members.map(member => {
      if (member.id === memberId) return member;
      const next = { ...member };
      if (next.fatherId === memberId && !fatherSet.has(next.id)) next.fatherId = '';
      if (next.motherId === memberId && !motherSet.has(next.id)) next.motherId = '';
      if (fatherSet.has(next.id)) next.fatherId = memberId;
      if (motherSet.has(next.id)) next.motherId = memberId;
      return next;
    });
  }

  function deleteMember(memberId) {
    state.members = state.members
      .filter(member => member.id !== memberId)
      .map(member => ({
        ...member,
        fatherId: member.fatherId === memberId ? '' : member.fatherId,
        motherId: member.motherId === memberId ? '' : member.motherId,
        spouseId: member.spouseId === memberId ? '' : member.spouseId,
      }));
    state.recipes = state.recipes.map(recipe => recipe.ownerId === memberId ? { ...recipe, ownerId: '' } : recipe);
    cleanMemberRelationships();
    persistAll();
    renderEverythingThatDependsOnMembers();
  }

  function renderMembers() {
    if (!membersGrid) return;
    membersGrid.innerHTML = '';

    if (state.members.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'card';
      empty.style.maxWidth = '460px';
      empty.innerHTML = '<div style="font-weight:600; margin-bottom:8px;">No members yet</div><div style="color:#7a8798;">Add your family members here, edit them any time, and connect relationships from this page.</div>';
      membersGrid.appendChild(empty);
      return;
    }

    state.members
      .slice()
      .sort((a, b) => a.year - b.year || a.name.localeCompare(b.name))
      .forEach(member => {
        const card = document.createElement('div');
        card.className = 'card member-card';
        card.style.width = '240px';
        card.style.position = 'relative';
        const summary = getMemberSummaryLines(member)
          .map(line => `<div class="member-card-meta">${escapeHtml(line)}</div>`)
          .join('');
        card.innerHTML = `
          <button class="delete-member-btn" type="button" title="Delete Member">&times;</button>
          <div class="flex flex-col align-center">
            <img src="${escapeHtml(member.photo || DEFAULT_AVATAR)}" class="avatar-lg mb-8" alt="${escapeHtml(member.name)}" />
            <div style="font-weight:600; text-align:center;">${escapeHtml(member.name)}</div>
            <div style="color:#888; margin-top:4px;">b. ${escapeHtml(member.year)}</div>
            <div style="color:#4a6fa5; font-size:1rem; margin-top:8px; text-align:center;">${escapeHtml(member.role || 'Family Member')}</div>
          </div>
          <div class="member-card-details">${summary || '<div class="member-card-meta">No relationships linked yet.</div>'}</div>
          <div class="member-card-actions">
            <button class="btn btn-secondary member-edit-btn" type="button">Edit Details</button>
          </div>
        `;
        card.querySelector('.member-edit-btn')?.addEventListener('click', () => openMemberEditor(member.id));
        card.querySelector('.delete-member-btn')?.addEventListener('click', event => {
          event.stopPropagation();
          deleteMember(member.id);
        });
        membersGrid.appendChild(card);
      });
  }

  function computeGenerationLevel(memberId, cache = new Map(), stack = new Set()) {
    if (cache.has(memberId)) return cache.get(memberId);
    if (stack.has(memberId)) return 0;
    const member = findMember(memberId);
    if (!member) return 0;
    stack.add(memberId);
    const parents = getParentIds(member).filter(parentId => findMember(parentId));
    const level = parents.length === 0 ? 0 : Math.max(...parents.map(parentId => computeGenerationLevel(parentId, cache, stack))) + 1;
    stack.delete(memberId);
    cache.set(memberId, level);
    return level;
  }

  function drawFamilyTreeLinks(layout, svg) {
    if (!layout || !svg) return;
    const width = Math.max(layout.scrollWidth, layout.clientWidth, 800);
    const height = Math.max(layout.scrollHeight, layout.clientHeight, 220);
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    svg.innerHTML = '';

    const layoutRect = layout.getBoundingClientRect();
    const nodeLookup = new Map();
    layout.querySelectorAll('.family-tree-node').forEach(node => {
      const rect = node.getBoundingClientRect();
      nodeLookup.set(node.dataset.memberId, {
        left: rect.left - layoutRect.left,
        top: rect.top - layoutRect.top,
        right: rect.left - layoutRect.left + rect.width,
        bottom: rect.top - layoutRect.top + rect.height,
        centerX: rect.left - layoutRect.left + rect.width / 2,
        centerY: rect.top - layoutRect.top + rect.height / 2,
      });
    });

    const spousePairs = new Set();
    state.members.forEach(member => {
      if (!member.spouseId) return;
      const pairKey = [member.id, member.spouseId].sort().join(':');
      if (spousePairs.has(pairKey)) return;
      spousePairs.add(pairKey);
      const first = nodeLookup.get(member.id);
      const second = nodeLookup.get(member.spouseId);
      if (!first || !second) return;
      const leftNode = first.centerX <= second.centerX ? first : second;
      const rightNode = first.centerX <= second.centerX ? second : first;
      const spouseLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      spouseLine.setAttribute('x1', String(leftNode.right));
      spouseLine.setAttribute('y1', String(leftNode.centerY));
      spouseLine.setAttribute('x2', String(rightNode.left));
      spouseLine.setAttribute('y2', String(rightNode.centerY));
      spouseLine.setAttribute('class', 'family-tree-link spouse-link');
      svg.appendChild(spouseLine);
    });

    state.members.forEach(member => {
      const child = nodeLookup.get(member.id);
      if (!child) return;
      const parents = getParentIds(member).map(parentId => nodeLookup.get(parentId)).filter(Boolean);
      if (parents.length === 0) return;

      const childMidY = child.top - 18;
      const intoChild = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      intoChild.setAttribute('x1', String(child.centerX));
      intoChild.setAttribute('y1', String(childMidY));
      intoChild.setAttribute('x2', String(child.centerX));
      intoChild.setAttribute('y2', String(child.top));
      intoChild.setAttribute('class', 'family-tree-link parent-link');
      svg.appendChild(intoChild);

      if (parents.length === 2) {
        const leftParent = parents[0].centerX <= parents[1].centerX ? parents[0] : parents[1];
        const rightParent = parents[0].centerX <= parents[1].centerX ? parents[1] : parents[0];
        const branchY = Math.max(leftParent.bottom, rightParent.bottom) + 18;
        const pairCenterX = (leftParent.centerX + rightParent.centerX) / 2;

        const topBridge = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        topBridge.setAttribute('x1', String(leftParent.centerX));
        topBridge.setAttribute('y1', String(branchY));
        topBridge.setAttribute('x2', String(rightParent.centerX));
        topBridge.setAttribute('y2', String(branchY));
        topBridge.setAttribute('class', 'family-tree-link parent-link');
        svg.appendChild(topBridge);

        const stem = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        stem.setAttribute('x1', String(pairCenterX));
        stem.setAttribute('y1', String(branchY));
        stem.setAttribute('x2', String(pairCenterX));
        stem.setAttribute('y2', String(childMidY));
        stem.setAttribute('class', 'family-tree-link parent-link');
        svg.appendChild(stem);

        const childBridge = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        childBridge.setAttribute('x1', String(pairCenterX));
        childBridge.setAttribute('y1', String(childMidY));
        childBridge.setAttribute('x2', String(child.centerX));
        childBridge.setAttribute('y2', String(childMidY));
        childBridge.setAttribute('class', 'family-tree-link parent-link');
        svg.appendChild(childBridge);
      } else {
        const parent = parents[0];
        const stem = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        stem.setAttribute('x1', String(parent.centerX));
        stem.setAttribute('y1', String(parent.bottom));
        stem.setAttribute('x2', String(parent.centerX));
        stem.setAttribute('y2', String(childMidY));
        stem.setAttribute('class', 'family-tree-link parent-link');
        svg.appendChild(stem);

        const childBridge = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        childBridge.setAttribute('x1', String(parent.centerX));
        childBridge.setAttribute('y1', String(childMidY));
        childBridge.setAttribute('x2', String(child.centerX));
        childBridge.setAttribute('y2', String(childMidY));
        childBridge.setAttribute('class', 'family-tree-link parent-link');
        svg.appendChild(childBridge);
      }
    });
  }

  function renderFamilyTree() {
    if (!familyTreeCanvas) return;
    familyTreeCanvas.innerHTML = '';
    if (state.members.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'card';
      empty.innerHTML = '<div style="font-weight:600; margin-bottom:8px;">No family tree yet</div><div style="color:#7a8798;">Create members and connect parents or partners from the Members page.</div>';
      familyTreeCanvas.appendChild(empty);
      return;
    }

    const scroll = document.createElement('div');
    scroll.className = 'family-tree-scroll';
    const layout = document.createElement('div');
    layout.className = 'family-tree-layout';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.classList.add('family-tree-links');
    layout.appendChild(svg);

    const cache = new Map();
    const memberLevels = new Map();
    state.members.forEach(member => memberLevels.set(member.id, computeGenerationLevel(member.id, cache)));

    let changed = true;
    while (changed) {
      changed = false;
      state.members.forEach(member => {
        if (!member.spouseId || !memberLevels.has(member.spouseId)) return;
        const nextLevel = Math.max(memberLevels.get(member.id), memberLevels.get(member.spouseId));
        if (memberLevels.get(member.id) !== nextLevel) {
          memberLevels.set(member.id, nextLevel);
          changed = true;
        }
        if (memberLevels.get(member.spouseId) !== nextLevel) {
          memberLevels.set(member.spouseId, nextLevel);
          changed = true;
        }
      });
    }

    const levels = new Map();
    state.members.forEach(member => {
      const level = memberLevels.get(member.id) || 0;
      if (!levels.has(level)) levels.set(level, []);
      levels.get(level).push(member);
    });

    Array.from(levels.keys()).sort((a, b) => a - b).forEach(level => {
      const row = document.createElement('div');
      row.className = 'family-tree-row';
      const seen = new Set();
      const groups = [];

      levels.get(level)
        .slice()
        .sort((a, b) => a.year - b.year || a.name.localeCompare(b.name))
        .forEach(member => {
          if (seen.has(member.id)) return;
          if (member.spouseId && memberLevels.get(member.spouseId) === level) {
            const spouse = findMember(member.spouseId);
            if (spouse && !seen.has(spouse.id)) {
              groups.push([member, spouse].sort((a, b) => a.year - b.year || a.name.localeCompare(b.name)));
              seen.add(member.id);
              seen.add(spouse.id);
              return;
            }
          }
          groups.push([member]);
          seen.add(member.id);
        });

      groups.forEach(group => {
        const groupEl = document.createElement('div');
        groupEl.className = group.length > 1 ? 'family-tree-group family-tree-group-pair' : 'family-tree-group';
        group.forEach(member => {
          const node = document.createElement('button');
          node.type = 'button';
          node.className = 'family-tree-node';
          node.dataset.memberId = member.id;
          const summary = getMemberSummaryLines(member)
            .slice(0, 3)
            .map(line => `<div class="family-tree-meta">${escapeHtml(line)}</div>`)
            .join('');
          node.innerHTML = `
            <img src="${escapeHtml(member.photo || DEFAULT_AVATAR)}" class="avatar-lg mb-8" alt="${escapeHtml(member.name)}" />
            <div class="family-tree-name">${escapeHtml(member.name)}</div>
            <div class="family-tree-year">b. ${escapeHtml(member.year)}</div>
            ${summary}
          `;
          node.addEventListener('click', () => openMemberEditor(member.id));
          groupEl.appendChild(node);
        });
        row.appendChild(groupEl);
      });

      layout.appendChild(row);
    });

    scroll.appendChild(layout);
    familyTreeCanvas.appendChild(scroll);
    requestAnimationFrame(() => drawFamilyTreeLinks(layout, svg));
  }

  function renderEverythingThatDependsOnMembers() {
    renderMembers();
    renderRelationshipOptions();
    renderChildCheckboxes(memberFatherChildrenList, 'fatherId');
    renderChildCheckboxes(memberMotherChildrenList, 'motherId');
    renderRecipeOwnerOptions();
    renderRecipes();
    renderFamilyTree();
    renderDashboard();
    renderSearchResults(searchInput?.value || '');
  }

  function ensureRecipeModal() {
    let modal = document.getElementById('recipeModal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'recipeModal';
    modal.className = 'modal-overlay hidden';
    modal.innerHTML = `
      <div class="modal recipe-modal">
        <button class="media-modal-close" id="closeRecipeModal" type="button" style="position:absolute;top:18px;right:24px;">&times;</button>
        <div id="recipeModalContent"></div>
      </div>
    `;
    document.body.appendChild(modal);
    return modal;
  }

  function openRecipeModal(recipe) {
    const modal = ensureRecipeModal();
    const owner = findMember(recipe.ownerId);
    const content = modal.querySelector('#recipeModalContent');
    content.innerHTML = `
      ${recipe.photo ? `<img src="${escapeHtml(recipe.photo)}" alt="${escapeHtml(recipe.name)}" style="width:100%;max-width:340px;display:block;margin:0 auto 18px auto;border-radius:10px;box-shadow:0 2px 12px rgba(0,0,0,0.08);" />` : ''}
      <h2 style="margin-bottom:10px;">${escapeHtml(recipe.name)}</h2>
      ${owner ? `<div class="mb-16" style="color:#4a6fa5;">Added by ${escapeHtml(owner.name)}</div>` : ''}
      <div style="margin-bottom:12px;"><strong>Ingredients:</strong><br><span style="white-space:pre-line;">${escapeHtml(recipe.ingredients)}</span></div>
      <div style="margin-bottom:12px;"><strong>Steps:</strong><br><span style="white-space:pre-line;">${escapeHtml(recipe.steps)}</span></div>
      ${recipe.story ? `<div style="margin-bottom:12px;"><strong>Story:</strong><br><span style="white-space:pre-line;">${escapeHtml(recipe.story)}</span></div>` : ''}
    `;
    modal.querySelector('#closeRecipeModal')?.addEventListener('click', closeRecipeModal, { once: true });
    modal.onclick = event => { if (event.target === modal) closeRecipeModal(); };
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function closeRecipeModal() {
    const modal = document.getElementById('recipeModal');
    if (!modal) return;
    modal.classList.add('hidden');
    document.body.style.overflow = '';
  }

  function renderRecipes() {
    if (!recipesGrid) return;
    recipesGrid.innerHTML = '';
    if (state.recipes.length === 0) {
      const emptyState = document.createElement('div');
      emptyState.className = 'card';
      emptyState.style.maxWidth = '460px';
      emptyState.textContent = 'No recipes yet. Add your first family recipe to start collecting them here.';
      recipesGrid.appendChild(emptyState);
      return;
    }
    state.recipes.forEach(recipe => {
      const owner = findMember(recipe.ownerId);
      const card = document.createElement('div');
      card.className = 'card';
      card.style.width = '220px';
      card.style.position = 'relative';
      card.innerHTML = `
        ${recipe.photo ? `<img src="${escapeHtml(recipe.photo)}" alt="${escapeHtml(recipe.name)}" style="width:100%; border-radius:8px; margin-bottom:8px;" />` : ''}
        <div style="font-weight:600;">${escapeHtml(recipe.name)}</div>
        <div class="mb-8" style="color:#888;">${escapeHtml(recipe.story || 'No story added yet.')}</div>
        ${owner ? `<div class="badge">${escapeHtml(owner.name)}</div>` : ''}
        <button class="media-delete-btn" type="button" title="Delete Recipe">&times;</button>
      `;
      card.addEventListener('click', event => {
        if (event.target.closest('.media-delete-btn')) return;
        openRecipeModal(recipe);
      });
      card.querySelector('.media-delete-btn')?.addEventListener('click', event => {
        event.stopPropagation();
        state.recipes = state.recipes.filter(existingRecipe => existingRecipe.id !== recipe.id);
        persistAll();
        renderRecipes();
        renderDashboard();
        renderSearchResults(searchInput?.value || '');
      });
      recipesGrid.appendChild(card);
    });
  }

  function renderMediaGallery() {
    if (!mediaGallery) return;
    mediaGallery.innerHTML = '';
    if (state.media.length === 0) {
      const emptyState = document.createElement('div');
      emptyState.className = 'card';
      emptyState.textContent = 'Upload a photo to start building your family gallery.';
      mediaGallery.appendChild(emptyState);
      return;
    }
    state.media.forEach((item, index) => {
      const wrapper = document.createElement('div');
      wrapper.className = 'media-img-wrapper';
      wrapper.style.width = '140px';
      wrapper.style.height = '140px';
      wrapper.innerHTML = `
        <img src="${escapeHtml(item.url)}" alt="${escapeHtml(item.name || 'Family photo')}" style="cursor:pointer; width:140px; height:140px; object-fit:cover;" />
        <button class="media-delete-btn" type="button" title="Delete Image">&times;</button>
      `;
      wrapper.querySelector('img')?.addEventListener('click', () => openMediaModal(index));
      wrapper.querySelector('.media-delete-btn')?.addEventListener('click', event => {
        event.stopPropagation();
        state.media = state.media.filter(mediaItem => mediaItem.id !== item.id);
        persistAll();
        renderMediaGallery();
        renderDashboard();
        renderSearchResults(searchInput?.value || '');
        if (mediaModal && !mediaModal.classList.contains('hidden')) closeMediaModal();
      });
      mediaGallery.appendChild(wrapper);
    });
  }

  function openMediaModal(index) {
    if (!state.media[index] || !mediaModal || !mediaModalImg) return;
    currentMediaIndex = index;
    mediaModalImg.src = state.media[index].url;
    mediaModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function closeMediaModal() {
    if (!mediaModal) return;
    mediaModal.classList.add('hidden');
    document.body.style.overflow = '';
  }

  function showMediaAt(index) {
    if (state.media.length === 0 || !mediaModalImg) return;
    if (index < 0) index = state.media.length - 1;
    if (index >= state.media.length) index = 0;
    currentMediaIndex = index;
    mediaModalImg.src = state.media[index].url;
  }

  function openMemoryEditor(memoryId = null) {
    editingMemoryId = memoryId;
    const memory = memoryId ? state.memories.find(item => item.id === memoryId) : null;
    if (memoryModalTitle) memoryModalTitle.textContent = memory ? 'Edit Memory' : 'Add Memory';
    if (memoryEntryError) memoryEntryError.textContent = '';
    memoryEntryForm?.reset();
    if (memoryTitleInput) memoryTitleInput.value = memory?.title || '';
    if (memoryYearInput) memoryYearInput.value = memory?.year || '';
    if (memoryContentInput) memoryContentInput.value = memory?.content || '';
    memoryEntryModal?.classList.remove('hidden');
  }

  function closeMemoryEditor() {
    editingMemoryId = null;
    memoryEntryModal?.classList.add('hidden');
    memoryEntryForm?.reset();
    if (memoryEntryError) memoryEntryError.textContent = '';
    if (memoryModalTitle) memoryModalTitle.textContent = 'Add Memory';
  }

  function renderMemories() {
    if (!memoriesGrid) return;
    memoriesGrid.innerHTML = '';
    if (state.memories.length === 0) {
      const emptyState = document.createElement('div');
      emptyState.className = 'card';
      emptyState.style.maxWidth = '460px';
      emptyState.textContent = 'No memories yet. Add a written memory to keep stories and moments safe.';
      memoriesGrid.appendChild(emptyState);
      return;
    }

    [...state.memories]
      .sort((a, b) => Number(b.year || 0) - Number(a.year || 0) || Number(b.createdAt || 0) - Number(a.createdAt || 0))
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
          state.memories = state.memories.filter(item => item.id !== memory.id);
          persistAll();
          renderMemories();
          renderDashboard();
          renderSearchResults(searchInput?.value || '');
        });
        memoriesGrid.appendChild(card);
      });
  }

  function formatCurrency(amount) {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(amount || 0));
  }

  function openFinanceEditor(financeId = null) {
    editingFinanceId = financeId;
    const entry = financeId ? state.finances.find(item => item.id === financeId) : null;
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
    editingFinanceId = null;
    financeEntryModal?.classList.add('hidden');
    financeEntryForm?.reset();
    if (financeEntryError) financeEntryError.textContent = '';
    if (financeModalTitle) financeModalTitle.textContent = 'Add Financial Record';
  }

  function renderFinances() {
    if (!financesGrid) return;
    financesGrid.innerHTML = '';

    const assets = state.finances
      .filter(entry => ['asset', 'investment'].includes(entry.category))
      .reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
    const liabilities = state.finances
      .filter(entry => ['liability', 'debt'].includes(entry.category))
      .reduce((sum, entry) => sum + Number(entry.amount || 0), 0);

    if (financeAssetsTotal) financeAssetsTotal.textContent = formatCurrency(assets);
    if (financeLiabilitiesTotal) financeLiabilitiesTotal.textContent = formatCurrency(liabilities);
    if (financeNetWorthTotal) financeNetWorthTotal.textContent = formatCurrency(assets - liabilities);

    if (state.finances.length === 0) {
      const emptyState = document.createElement('div');
      emptyState.className = 'card';
      emptyState.style.maxWidth = '460px';
      emptyState.textContent = 'No financial records yet. Add assets, liabilities, debts, and other important items here.';
      financesGrid.appendChild(emptyState);
      return;
    }

    [...state.finances]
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
          state.finances = state.finances.filter(item => item.id !== entry.id);
          persistAll();
          renderFinances();
          renderDashboard();
        });
        financesGrid.appendChild(card);
      });
  }

  function renderTimeline() {
    if (!timelineContainer) return;
    timelineContainer.innerHTML = '';
    if (state.timeline.length === 0) {
      const emptyState = document.createElement('div');
      emptyState.className = 'card';
      emptyState.textContent = 'No timeline events yet. Add milestones to build your family history.';
      timelineContainer.appendChild(emptyState);
      return;
    }
    [...state.timeline]
      .sort((a, b) => Number(a.year) - Number(b.year))
      .forEach(eventItem => {
        const row = document.createElement('div');
        row.className = 'timeline-event';
        row.innerHTML = `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
            <div>
              <div style="font-weight:600;">${escapeHtml(eventItem.title)}</div>
              <div style="color:#888;">${escapeHtml(eventItem.year)}</div>
              <div>${escapeHtml(eventItem.description)}</div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="btn btn-secondary btn-sm" type="button">Edit</button>
              <button class="btn btn-danger btn-sm" type="button">Delete</button>
            </div>
          </div>
        `;
        const [editButton, deleteButton] = row.querySelectorAll('button');
        editButton?.addEventListener('click', () => {
          editingTimelineId = eventItem.id;
          if (timelineModalTitle) timelineModalTitle.textContent = 'Edit Timeline Event';
          if (timelineEventTitle) timelineEventTitle.value = eventItem.title;
          if (timelineEventYear) timelineEventYear.value = eventItem.year;
          if (timelineEventDesc) timelineEventDesc.value = eventItem.description;
          if (timelineEventError) timelineEventError.textContent = '';
          timelineEventModal?.classList.remove('hidden');
        });
        deleteButton?.addEventListener('click', () => {
          state.timeline = state.timeline.filter(existingEvent => existingEvent.id !== eventItem.id);
          persistAll();
          renderTimeline();
          renderDashboard();
          renderSearchResults(searchInput?.value || '');
        });
        timelineContainer.appendChild(row);
      });
  }

  function renderTimeCapsules() {
    if (!timeCapsulesGrid) return;
    timeCapsulesGrid.innerHTML = '';
    if (state.capsules.length === 0) {
      const emptyState = document.createElement('div');
      emptyState.className = 'card';
      emptyState.style.maxWidth = '460px';
      emptyState.textContent = 'No time capsules yet. Create one to save a message for the future.';
      timeCapsulesGrid.appendChild(emptyState);
      return;
    }

    [...state.capsules]
      .sort((a, b) => new Date(a.unlockDate).getTime() - new Date(b.unlockDate).getTime())
      .forEach(capsule => {
        const unlocked = new Date(capsule.unlockDate).getTime() <= Date.now();
        const card = document.createElement('div');
        card.className = 'card capsule-card';
        card.innerHTML = `
          <button class="capsule-delete-btn" type="button" title="Delete Capsule">&times;</button>
          <div style="font-weight:600; margin-bottom:8px;">${escapeHtml(capsule.title)}</div>
          <div style="color:#888; margin-bottom:8px;">Unlocks: ${escapeHtml(capsule.unlockDate)}</div>
          <div style="margin-bottom:8px;">${unlocked ? escapeHtml(capsule.message) : 'Locked until the unlock date.'}</div>
          ${unlocked && capsule.image ? `<img src="${escapeHtml(capsule.image)}" alt="${escapeHtml(capsule.title)}" style="width:100%; border-radius:8px; max-height:140px; object-fit:cover;" />` : ''}
        `;
        card.querySelector('.capsule-delete-btn')?.addEventListener('click', () => {
          state.capsules = state.capsules.filter(existingCapsule => existingCapsule.id !== capsule.id);
          persistAll();
          renderTimeCapsules();
          renderDashboard();
        });
        timeCapsulesGrid.appendChild(card);
      });
  }

  function renderSearchResults(rawQuery = '') {
    const query = rawQuery.trim().toLowerCase();
    const hasQuery = query.length > 0;
    const matches = value => !hasQuery || String(value ?? '').toLowerCase().includes(query);

    const matchingMembers = state.members.filter(member => [member.name, member.role, member.bio].some(matches)).slice(0, 6);
    const matchingMemories = state.memories.filter(memory => [memory.title, memory.content, memory.year].some(matches)).slice(0, 6);
    const matchingRecipes = state.recipes.filter(recipe => [recipe.name, recipe.story, recipe.ingredients].some(matches)).slice(0, 6);
    const matchingMedia = state.media.filter(media => [media.name].some(matches)).slice(0, 6);

    if (searchMembersResults) {
      searchMembersResults.innerHTML = matchingMembers.length
        ? matchingMembers.map(member => `
            <div class="card flex flex-col align-center" style="width:140px;">
              <img src="${escapeHtml(member.photo || DEFAULT_AVATAR)}" class="avatar-sm mb-8" alt="${escapeHtml(member.name)}" />
              <div style="text-align:center;">${escapeHtml(member.name)}</div>
            </div>
          `).join('')
        : '<div class="card">No matching members.</div>';
    }

    if (searchMemoriesResults) {
      searchMemoriesResults.innerHTML = matchingMemories.length
        ? matchingMemories.map(memory => `
            <div class="card" style="width:220px;">
              <div style="font-weight:600;">${escapeHtml(memory.title)}</div>
              <div style="color:#888;">${escapeHtml(memory.year || 'Written memory')}</div>
              <div>${escapeHtml(memory.content)}</div>
            </div>
          `).join('')
        : '<div class="card">No matching written memories.</div>';
    }

    if (searchRecipesResults) {
      searchRecipesResults.innerHTML = matchingRecipes.length
        ? matchingRecipes.map(recipe => `
            <div class="card" style="width:220px;">
              <div style="font-weight:600;">${escapeHtml(recipe.name)}</div>
              <div>${escapeHtml(recipe.story || 'No story added yet.')}</div>
            </div>
          `).join('')
        : '<div class="card">No matching recipes.</div>';
    }

    if (searchMediaResults) {
      searchMediaResults.innerHTML = matchingMedia.length
        ? matchingMedia.map(media => `
            <div class="card" style="width:120px;">
              <img src="${escapeHtml(media.url)}" alt="${escapeHtml(media.name || 'Photo')}" style="width:100%; border-radius:8px;" />
            </div>
          `).join('')
        : '<div class="card">No matching photos.</div>';
    }
  }

  loadState();

  openAddMemberModalBtn?.addEventListener('click', () => openMemberEditor());
  cancelAddMemberBtn?.addEventListener('click', closeMemberEditor);
  addMemberModal?.addEventListener('click', event => {
    if (event.target === addMemberModal) closeMemberEditor();
  });

  addMemberForm?.addEventListener('submit', async event => {
    event.preventDefault();
    event.stopImmediatePropagation();

    const name = memberNameInput?.value.trim() || '';
    const year = Number(memberBirthYearInput?.value || 0);
    const photoUrl = memberPhotoInput?.value.trim() || '';
    const photoFile = memberPhotoFileInput?.files?.[0];
    const existingPhoto = addMemberForm?.dataset.existingPhoto || '';
    const bio = memberBioInput?.value.trim() || '';
    const role = memberRoleInput?.value.trim() || '';
    const fatherId = memberFatherSelect?.value || '';
    const motherId = memberMotherSelect?.value || '';
    const spouseId = memberPartnerSelect?.value || '';
    const fatherChildIds = getCheckedValues(memberFatherChildrenList);
    const motherChildIds = getCheckedValues(memberMotherChildrenList);

    if (!name) {
      if (addMemberError) addMemberError.textContent = 'Full Name is required.';
      return;
    }
    if (!year || year < 1800 || year > 2100) {
      if (addMemberError) addMemberError.textContent = 'Birth Year must be between 1800 and 2100.';
      return;
    }
    if (fatherId && fatherId === motherId) {
      if (addMemberError) addMemberError.textContent = 'Father and mother should be different people.';
      return;
    }
    if (spouseId && (spouseId === fatherId || spouseId === motherId)) {
      if (addMemberError) addMemberError.textContent = 'Partner cannot be the same as a listed parent.';
      return;
    }
    if (fatherChildIds.some(id => motherChildIds.includes(id))) {
      if (addMemberError) addMemberError.textContent = 'The same child cannot be assigned as both father and mother from one member.';
      return;
    }

    const memberId = editingMemberId || generateId('member');
    try {
      const uploadedPhoto = photoFile ? await readImageFile(photoFile) : '';
      const photo = uploadedPhoto || photoUrl || existingPhoto;

      if (editingMemberId) {
        state.members = state.members.map(member => (
          member.id === editingMemberId
            ? { ...member, name, year, photo, bio, role, fatherId, motherId, spouseId }
            : member
        ));
      } else {
        state.members.push({ id: memberId, name, year, photo, bio, role, fatherId, motherId, spouseId, createdAt: Date.now() });
      }

      saveSpouseLinks(memberId, spouseId);
      applyChildAssignments(memberId, fatherChildIds, motherChildIds);
      cleanMemberRelationships();
      persistAll();
      renderEverythingThatDependsOnMembers();
      closeMemberEditor();
    } catch (error) {
      if (addMemberError) addMemberError.textContent = error.message;
    }
  }, true);

  openAddRecipePageBtn?.addEventListener('click', () => {
    if (addRecipeError) addRecipeError.textContent = '';
    showPage('add-recipe');
  });

  addRecipeForm?.addEventListener('submit', async event => {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (addRecipeError) addRecipeError.textContent = '';
    const name = document.getElementById('recipeName')?.value.trim() || '';
    const ingredients = document.getElementById('recipeIngredients')?.value.trim() || '';
    const steps = document.getElementById('recipeSteps')?.value.trim() || '';
    const story = document.getElementById('recipeStory')?.value.trim() || '';
    const ownerId = document.getElementById('recipeOwner')?.value || '';
    const photoFile = document.getElementById('recipePhoto')?.files?.[0];
    if (!name || !ingredients || !steps) {
      if (addRecipeError) addRecipeError.textContent = 'Recipe name, ingredients, and steps are required.';
      return;
    }
    try {
      const photo = await readImageFile(photoFile);
      state.recipes.push({ id: generateId('recipe'), name, ingredients, steps, story, ownerId, photo, createdAt: Date.now() });
      persistAll();
      renderRecipes();
      renderDashboard();
      addRecipeForm.reset();
      renderRecipeOwnerOptions();
      renderSearchResults(searchInput?.value || '');
      showPage('recipes');
    } catch (error) {
      if (addRecipeError) addRecipeError.textContent = error.message;
    }
  }, true);

  mediaFileBtn?.addEventListener('click', () => {
    if (!mediaFileInput) return;
    mediaFileInput.value = '';
    mediaFileInput.click();
  });

  mediaFileInput?.addEventListener('change', () => {
    if (mediaFileName) mediaFileName.textContent = mediaFileInput.files?.[0]?.name || '';
  });

  mediaUploadForm?.addEventListener('submit', async event => {
    event.preventDefault();
    event.stopImmediatePropagation();
    const file = mediaFileInput?.files?.[0];
    if (!file) {
      alert('Please choose an image to upload.');
      return;
    }
    try {
      const url = await readImageFile(file);
      state.media.push({ id: generateId('media'), url, name: file.name, createdAt: Date.now() });
      persistAll();
      renderMediaGallery();
      renderDashboard();
      mediaUploadForm.reset();
      if (mediaFileName) mediaFileName.textContent = '';
      renderSearchResults(searchInput?.value || '');
    } catch (error) {
      alert(error.message);
    }
  }, true);

  mediaModalPrev?.addEventListener('click', event => {
    event.stopPropagation();
    showMediaAt(currentMediaIndex - 1);
  });
  mediaModalNext?.addEventListener('click', event => {
    event.stopPropagation();
    showMediaAt(currentMediaIndex + 1);
  });
  mediaModalClose?.addEventListener('click', event => {
    event.stopPropagation();
    closeMediaModal();
  });
  mediaModal?.addEventListener('click', event => {
    if (event.target === mediaModal) closeMediaModal();
  });

  addTimelineEventBtn?.addEventListener('click', () => {
    editingTimelineId = null;
    if (timelineModalTitle) timelineModalTitle.textContent = 'Add Timeline Event';
    if (timelineEventError) timelineEventError.textContent = '';
    timelineEventForm?.reset();
    timelineEventModal?.classList.remove('hidden');
  });

  cancelTimelineEventBtn?.addEventListener('click', () => {
    timelineEventModal?.classList.add('hidden');
    editingTimelineId = null;
    if (timelineEventError) timelineEventError.textContent = '';
  });

  timelineEventModal?.addEventListener('click', event => {
    if (event.target === timelineEventModal) {
      timelineEventModal.classList.add('hidden');
      editingTimelineId = null;
      if (timelineEventError) timelineEventError.textContent = '';
    }
  });

  timelineEventForm?.addEventListener('submit', event => {
    event.preventDefault();
    event.stopImmediatePropagation();
    const title = timelineEventTitle?.value.trim() || '';
    const year = Number(timelineEventYear?.value || 0);
    const description = timelineEventDesc?.value.trim() || '';
    if (!title || !description || !year || year < 1800 || year > 2100) {
      if (timelineEventError) timelineEventError.textContent = 'Please fill all fields with valid values.';
      return;
    }
    if (editingTimelineId) {
      state.timeline = state.timeline.map(eventItem => eventItem.id === editingTimelineId ? { ...eventItem, title, year, description } : eventItem);
    } else {
      state.timeline.push({ id: generateId('timeline'), title, year, description, createdAt: Date.now() });
    }
    persistAll();
    renderTimeline();
    renderDashboard();
    renderSearchResults(searchInput?.value || '');
    timelineEventModal?.classList.add('hidden');
    editingTimelineId = null;
    timelineEventForm?.reset();
    if (timelineEventError) timelineEventError.textContent = '';
  }, true);

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      closeMediaModal();
      closeRecipeModal();
      timelineEventModal?.classList.add('hidden');
      closeMemberEditor();
    }
    if (mediaModal && !mediaModal.classList.contains('hidden')) {
      if (event.key === 'ArrowLeft') showMediaAt(currentMediaIndex - 1);
      if (event.key === 'ArrowRight') showMediaAt(currentMediaIndex + 1);
    }
  });

  window.addEventListener('resize', () => {
    if (!document.getElementById('family-tree')?.classList.contains('hidden')) {
      renderFamilyTree();
    }
  });

  createTimeCapsuleBtn?.addEventListener('click', () => {
    timeCapsuleForm?.reset();
    if (timeCapsuleError) timeCapsuleError.textContent = '';
    timeCapsuleModal?.classList.remove('hidden');
  });

  cancelTimeCapsuleBtn?.addEventListener('click', () => {
    timeCapsuleModal?.classList.add('hidden');
    if (timeCapsuleError) timeCapsuleError.textContent = '';
  });

  timeCapsuleModal?.addEventListener('click', event => {
    if (event.target === timeCapsuleModal) {
      timeCapsuleModal.classList.add('hidden');
      if (timeCapsuleError) timeCapsuleError.textContent = '';
    }
  });

  timeCapsuleForm?.addEventListener('submit', async event => {
    event.preventDefault();
    const title = capsuleTitle?.value.trim() || '';
    const unlockDate = capsuleUnlockDate?.value || '';
    const message = capsuleMessage?.value.trim() || '';
    const imageFile = capsuleImage?.files?.[0];
    if (!title || !unlockDate || !message) {
      if (timeCapsuleError) timeCapsuleError.textContent = 'Please fill in the title, unlock date, and message.';
      return;
    }
    try {
      const image = await readImageFile(imageFile);
      state.capsules.push({ id: generateId('capsule'), title, unlockDate, message, image, createdAt: Date.now() });
      persistAll();
      renderTimeCapsules();
      renderDashboard();
      timeCapsuleForm.reset();
      if (timeCapsuleError) timeCapsuleError.textContent = '';
      timeCapsuleModal?.classList.add('hidden');
    } catch (error) {
      if (timeCapsuleError) timeCapsuleError.textContent = error.message;
    }
  });

  searchInput?.addEventListener('input', () => {
    renderSearchResults(searchInput.value);
  });

  renderEverythingThatDependsOnMembers();
  renderMediaGallery();
  renderTimeline();
  renderTimeCapsules();
  renderDashboard();
  renderSearchResults();
  showPage('dashboard');
});
