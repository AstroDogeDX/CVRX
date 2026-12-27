import { apiTextHtml, decodeHtmlEntities, escapeHtml } from './astrolib/html.js';
﻿// =======
// MODULES
// =======

import { pushToast } from './astrolib/toasty_notifications.js';
import { applyTooltips, setRichTooltip } from './astrolib/tooltip.js';
import { parseMarkdown } from './astrolib/github_markdown_parser.js';
import { 
    generateInstanceJoinLink,
    openDeepLink 
} from './astrolib/deeplinks.js';
import {
    DetailsType,
    getCurrentEntityType,
    getEntityClassPrefix,
    updateDetailsWindowClasses,
    removeAllButtonContainers,
    clearAllTabs,
    createTabButton,
    createTabPane,
    createDetailsSegment,
    createDetailsHeaderStructure,
    updateInstanceCount,
    addEntityTabs,
    createUserDetailsHeader,
    ShowDetails,
    applyAutoFitFont
} from './astrolib/details_constructor.js';
import { loadShares } from './astrolib/shares.js';
import {
    markImageReady,
    clearImageCache,
    getCachedImage,
    setImageSource,
    initializeFriendsModule,
    updateCurrentActiveUser,
    createFriendsListCategory,
    getFriendStatus,
    loadFriendCategories,
    handleFriendsRefresh,
    initializeFriendsPage,
    setupFriendsTextFilter,
    applyFriendFilter,
    loadAvatarCategories,
    handleAvatarsRefresh,
    initializeAvatarsPage,
    setupAvatarsTextFilter,
    applyAvatarFilter,
    loadWorldCategories,
    handleWorldsRefresh,
    initializeWorldsPage,
    setupWorldsTextFilter,
    applyWorldFilter,
    loadPropCategories,
    handlePropsRefresh,
    initializePropsPage,
    setupPropsTextFilter,
    applyPropFilter,
    handleUserContentFailed,
    refreshContentAfterFavoritesUpdate,
    resetUserContentCache
} from './astrolib/user_content.js';
import { loadCategoriesManager } from './astrolib/categories_manager.js';
import {
    initializeGroupsModule,
    loadGroups,
    initializeGroupsPage,
    setupGroupsTextFilter,
    setupGroupsFilterButtons,
    setupGroupsRefreshButton,
    showGroupDetails,
    setCurrentUserId,
} from './astrolib/groups.js';

// ===========
// GLOBAL VARS
// ===========

// Image cache and helper functions are imported from user_content.js

// Store the current active user for filtering purposes
let currentActiveUser = null;

// Store active instances for filtering in world details
let activeInstances = [];
let currentWorldDetailsId = null; // Track the currently open world details

// Dismissed-state tracking. Entries live as long as the matching invite is in
// the canonical pending list; pruneDismissedAgainstPending() is called from
// each update listener to drop entries whose invite is no longer pending.
// This mirrors the server-side scheme and avoids the old time-based janitor
// that could re-show a still-pending group invite after 10 idle minutes.
const dismissedInvites = new Map();
const dismissedInviteRequests = new Map();
const dismissedGroupInvites = new Map();

function pruneDismissedAgainstPending(dismissedMap, currentIds) {
    for (const id of dismissedMap.keys()) {
        if (!currentIds.has(id)) dismissedMap.delete(id);
    }
}

// Function to check if an invite is dismissed
function isInviteDismissed(inviteId) {
    return dismissedInvites.has(inviteId);
}

// Function to check if an invite request is dismissed
function isInviteRequestDismissed(inviteRequestId) {
    return dismissedInviteRequests.has(inviteRequestId);
}

// Function to check if a group invite is dismissed
function isGroupInviteDismissed(groupId) {
    return dismissedGroupInvites.has(groupId);
}

// Function to mark an invite as dismissed
function markInviteDismissed(inviteId) {
    dismissedInvites.set(inviteId, Date.now());
    log(`Marked invite ${inviteId} as dismissed`);
    // Also notify the server to prevent desktop notifications
    window.API.markInviteDismissed(inviteId).catch(error => {
        log('Failed to mark invite as dismissed on server:', error);
    });
}

// Function to mark an invite request as dismissed
function markInviteRequestDismissed(inviteRequestId) {
    dismissedInviteRequests.set(inviteRequestId, Date.now());
    log(`Marked invite request ${inviteRequestId} as dismissed`);
    // Also notify the server to prevent desktop notifications
    window.API.markInviteRequestDismissed(inviteRequestId).catch(error => {
        log('Failed to mark invite request as dismissed on server:', error);
    });
}

// Function to mark a group invite as dismissed
function markGroupInviteDismissed(groupId) {
    dismissedGroupInvites.set(groupId, Date.now());
    log(`Marked group invite ${groupId} as dismissed`);
    window.API.markGroupInviteDismissed(groupId).catch(error => {
        log('Failed to mark group invite as dismissed on server:', error);
    });
}

const PrivacyLevel = Object.freeze({
    Public: 0,
    FriendsOfFriends: 1,
    Friends: 2,
    Group: 3,
    EveryoneCanInvite: 4,
    OwnerMustInvite: 5,
    GroupsPlus: 6,
    GroupPublic: 7,
});

const GetPrivacyLevelName = (privacyLevel) => {
    switch (privacyLevel) {
        case PrivacyLevel.Public: return 'Public';
        case PrivacyLevel.FriendsOfFriends: return 'Friends of Friends';
        case PrivacyLevel.Friends: return 'Friends Only';
        case PrivacyLevel.Group: return 'Group';
        case PrivacyLevel.GroupsPlus: return 'Friends of Group';
        case PrivacyLevel.GroupPublic: return 'Group Public';
        case PrivacyLevel.EveryoneCanInvite: return 'Everyone Can Invite';
        case PrivacyLevel.OwnerMustInvite: return 'Owner Must Invite';
        default: return 'Unknown';
    }
};

const AvatarCategories = Object.freeze({
    Public: 'avtrpublic',
    Shared: 'avtrshared',
    Mine: 'avtrmine',
});

const PropCategories = Object.freeze({
    Mine: 'propmine',
    Shared: 'propshared',
});

const ActivityUpdatesType = Object.freeze({
    Friends: 'friends',
    Invites: 'invites',
    InviteRequests: 'inviteRequests',
});

// Grab the isPackaged and save it
let isPackaged = false;
window.API.isPackaged().then(packaged => {
    isPackaged = packaged;
    console.log(`Logging on the renderer will be: ${packaged ? 'disabled' : 'enabled'}!`);
});

// =========
// FUNCTIONS
// =========

function log(msg) {
    if (!isPackaged) console.log(msg);
}

// Page changes via the Nav Bar
function hideAllDisplayWrappers() {
    document.querySelectorAll('.display-wrapper').forEach((e) => {
        e.style.display = 'none';
    });
}

function setPageTitle(page) {
    document.title = 'CVRX - ' + page.charAt(0).toUpperCase() + page.slice(1);
}

function setInputValueAndFocus(selector, value) {
    const inputElement = document.querySelector(selector);
    inputElement.value = value;
    inputElement.focus({ focusVisible: true });
}

function removeFilteredItemClass(selector) {
    document.querySelectorAll(selector).forEach((e) => {
        e.classList.remove('filtered-item');
        e.style.display = ''; // Reset display style to make items visible again
    });
}

function loadAndFilterPageContent(page, elementSelector, loadFunction, filterSelector) {
    const element = document.querySelector(elementSelector);
    const loadingElement = document.querySelector(`.${page}-loading`);
    const wrapperElement = document.querySelector(`.${page}-wrapper`);
    
    if (!element.hasAttribute(`loaded-${page}`)) {
        // Show loading state
        if (loadingElement) {
            loadingElement.classList.remove('hidden');
        }
        // Hide wrapper during loading
        if (wrapperElement) {
            wrapperElement.style.display = 'none';
        }
        
        // Set a loading flag but not the loaded flag yet
        element.setAttribute(`loading-${page}`, '');
        loadFunction();
    } else {
        // Content already loaded, hide loading state immediately
        if (loadingElement) {
            loadingElement.classList.add('hidden');
        }
        // Show wrapper if content exists
        if (wrapperElement) {
            wrapperElement.style.display = '';
        }
    }
    
    setInputValueAndFocus(filterSelector, '');
    removeFilteredItemClass(`.${page}-wrapper--${page}-node`);
}

function swapNavPages(page) {
    hideAllDisplayWrappers();
    document.getElementById(`display-${page}`).style.display = 'grid';
    setPageTitle(page);

    // Clear friend activity filter when navigating away from home
    if (page !== 'home') {
        const friendActivityFilter = document.querySelector('#friend-activity-filter');
        if (friendActivityFilter) {
            friendActivityFilter.value = '';
        }
    }

    switch (page) {
        case 'search':
            setInputValueAndFocus('#search-bar', '');
            hideAllSearchCategories();
            document.querySelector('.search-status').classList.remove('hidden');
            document.querySelector('.search-no-results').classList.add('hidden');
            document.querySelector('.search-loading').classList.add('hidden');
            break;
        case 'friends':
            initializeFriendsPage();
            break;
        case 'avatars':
            loadAndFilterPageContent('avatars', '#display-avatars', window.API.refreshGetActiveUserAvatars, '#avatars-filter');
            // Initialize avatars page
            initializeAvatarsPage();
            break;
        case 'worlds':
            loadAndFilterPageContent('worlds', '#display-worlds', window.API.refreshGetActiveUserWorlds, '#worlds-filter');
            // Initialize worlds page
            initializeWorldsPage();
            break;
        case 'props':
            loadAndFilterPageContent('props', '#display-props', window.API.refreshGetActiveUserProps, '#props-filter');
            // Initialize props page
            initializePropsPage();
            break;
        case 'groups':
            // Groups uses invoke (not send), so we handle loading directly
            const groupsDisplay = document.querySelector('#display-groups');
            if (!groupsDisplay.hasAttribute('loaded-groups')) {
                loadGroups();
            }
            initializeGroupsPage();
            break;
    }

    // Hide the loading screen
    document.querySelector('.cvrx-main').style.display = 'grid';
    document.querySelector('.loading-shade').style.display = 'none';
}

// Simplify Element w/ Stuff Creation
export function createElement(type, options = {}) {
    const element = document.createElement(type);
    if (options.id) element.id = options.id;
    if (options.className) element.className = options.className;
    if (options.src) element.src = options.src;
    if (options.innerHTML) element.innerHTML = options.innerHTML;
    if (options.textContent) element.textContent = options.textContent;
    if (options.onClick) element.addEventListener('click', options.onClick);
    if (options.tooltip) element.dataset.tooltip = options.tooltip;
    return element;
}

// Shared prompt layer helpers. Multiple modals can be open at once (e.g. the
// updater modal opening on top of an existing socket-disconnect prompt), so
// the shade must only be hidden when the last modal has been removed —
// otherwise closing one modal also hides any siblings still in the layer.
export function openPrompt(modal) {
    const shade = document.querySelector('.prompt-layer');
    if (!shade) return;
    if (modal && modal.parentNode !== shade) shade.appendChild(modal);
    shade.style.display = 'flex';
}

export function closePrompt(modal) {
    const shade = document.querySelector('.prompt-layer');
    if (!shade) return;
    if (modal && modal.parentNode === shade) modal.remove();
    if (!shade.querySelector('.prompt')) shade.style.display = 'none';
}

// Temporary reconnect prompt - will be expanded with a proper library later.
function promptReconnect() {
    const newPrompt = createElement('div', { className: 'prompt' });
    const promptTitle = createElement('div', { className: 'prompt-title', textContent: 'Socket Error' });
    const promptText = createElement('div', { className: 'prompt-text', textContent: 'Socket failed to reconnect after 5 attempts. Click below to manually reconnect.' });
    const promptButtons = createElement('div', { className: 'prompt-buttons' });
    const confirmButton = createElement('button', {
        className: 'prompt-btn-confirm',
        textContent: 'Reconnect Socket',
        onClick: async () => {
            // Do your reconnect magic here.
            await window.API.reconnectWebSocket();
            closePrompt(newPrompt);
        },
    });

    promptButtons.append(confirmButton);
    newPrompt.append(promptTitle, promptText, promptButtons);
    openPrompt(newPrompt);
}

// Update prompt using the new modal system
function promptUpdate(updateInfo) {
    // If the update modal is already in the DOM (e.g. another modal closed
    // and hid the shade out from under it), just re-show the shade instead
    // of building a duplicate.
    const existingUpdatePrompt = document.querySelector('.prompt-layer .update-prompt');
    if (existingUpdatePrompt) {
        openPrompt(existingUpdatePrompt);
        return;
    }

    const newPrompt = createElement('div', { className: 'prompt update-prompt' });
    const promptTitle = createElement('div', { className: 'prompt-title', textContent: 'Update Available' });
    
    // Create main prompt text with version info
    const promptText = createElement('div', { className: 'prompt-text' });
    
    // Version announcement
    const versionAnnouncement = createElement('p', {
        innerHTML: `A new version (<strong>${escapeHtml(updateInfo.tagName)}</strong>) of CVRX is available!`
    });
    
    // Changelog header
    const changelogHeader = createElement('p', {
        innerHTML: 'Here are the changes:',
        className: 'changelog-header'
    });
    
    // Changelog content container
    const changelogContainer = createElement('div', {
        className: 'changelog-content',
        innerHTML: parseMarkdown(updateInfo.changeLogs)
    });
    
    // Append all content to prompt text
    promptText.append(versionAnnouncement, changelogHeader, changelogContainer);
    
    const promptButtons = createElement('div', { className: 'prompt-buttons' });

    // On Windows we can download + auto-install. On other platforms the same
    // button just opens the release page in the user's browser — they download
    // and install whichever package format they want (deb/rpm/AppImage/dmg).
    const downloadButton = createElement('button', {
        className: 'prompt-btn-confirm update-primary-action',
        textContent: updateInfo.autoInstall ? 'Download and Install' : 'View Release on GitHub',
        onClick: async () => {
            try {
                closePrompt(newPrompt);

                if (updateInfo.autoInstall) {
                    pushToast('Downloading update... The app will restart automatically once installation begins.', 'info');
                } else {
                    pushToast('Opening release page in your browser...', 'info');
                }

                await window.API.updateAction('download', updateInfo);
            } catch (error) {
                pushToast(updateInfo.autoInstall ? 'Failed to download update' : 'Failed to open release page', 'error');
            }
        },
    });

    const askLaterButton = createElement('button', {
        className: 'prompt-btn-neutral',
        textContent: 'Ask Again Later',
        onClick: async () => {
            try {
                await window.API.updateAction('askLater', updateInfo);
                closePrompt(newPrompt);
            } catch (error) {
                pushToast('Failed to set update reminder', 'error');
            }
        },
    });

    const ignoreButton = createElement('button', {
        className: 'prompt-btn-neutral',
        textContent: 'Ignore Until Restart',
        onClick: async () => {
            try {
                await window.API.updateAction('ignore', updateInfo);
                closePrompt(newPrompt);
            } catch (error) {
                pushToast('Failed to ignore update', 'error');
            }
        },
    });

    const skipButton = createElement('button', {
        className: 'prompt-btn-neutral',
        textContent: 'Skip This Version',
        onClick: async () => {
            try {
                await window.API.updateAction('skip', updateInfo);
                closePrompt(newPrompt);
            } catch (error) {
                pushToast('Failed to skip version', 'error');
            }
        },
    });

    promptButtons.append(downloadButton, askLaterButton, ignoreButton, skipButton);
    newPrompt.append(promptTitle, promptText, promptButtons);
    openPrompt(newPrompt);
}

// ===============
// EVERYTHING ELSE
// ===============

// Loading screen functionality
const loadingScreen = {
    element: document.querySelector('.loading-shade'),
    status: document.querySelector('.loading-status'),
    progress: document.querySelector('.loading-bar'),
    show: function() {
        this.element.style.display = 'flex';
        this.updateStatus('Loading...');
    },
    hide: function() {
        this.element.style.display = 'none';
    },
    updateStatus: function(text) {
        this.status.textContent = text;
    },
    updateProgress: function(percent) {
        this.progress.style.width = `${percent}%`;
    },
};

// Update loading screen visibility
window.API.onLoadingPage((_event) => {
    loadingScreen.show();
});

// Update loading screen status during authentication
window.API.onLoginPage((_event, _availableCredentials) => {
    loadingScreen.updateStatus('Checking credentials...');
});

// Surface authentication / initial-request failures in-app rather than via an
// OS error box that previously dragged the whole process down with it.
window.API.onAuthError((_event, errorDetails) => {
    loadingScreen.hide();

    const modal = createElement('div', { className: 'prompt' });
    const title = createElement('div', { className: 'prompt-title', textContent: 'Sign-In Failed' });
    const text = createElement('div', { className: 'prompt-text' });
    const summary = createElement('p', {
        textContent: 'Something went wrong while signing you in. Check your internet connection and try again. You’ve been logged out so you can pick a different profile or re-enter your credentials.',
    });
    const detail = createElement('pre', {
        className: 'auth-error-detail',
        textContent: errorDetails || 'Unknown error',
    });
    text.append(summary, detail);

    const buttons = createElement('div', { className: 'prompt-buttons' });
    const okButton = createElement('button', {
        className: 'prompt-btn-confirm',
        textContent: 'OK',
        onClick: () => closePrompt(modal),
    });
    buttons.append(okButton);

    modal.append(title, text, buttons);
    openPrompt(modal);
});

// Hide loading screen when main content is ready
window.API.onHomePage((_event) => {
    loadingScreen.hide();
    // Load friend categories when home page is ready
    loadFriendCategories();
    // Load avatar categories when home page is ready
    loadAvatarCategories();
    // Load prop categories when home page is ready
    loadPropCategories();
    // Load world categories when home page is ready
    loadWorldCategories();
    // Setup friends text filter
    setupFriendsTextFilter();
    // Setup avatars text filter
    setupAvatarsTextFilter();
    // Setup worlds text filter
    setupWorldsTextFilter();
    // Setup props text filter
    setupPropsTextFilter();
    // Setup groups text filter and buttons
    setupGroupsTextFilter();
    setupGroupsFilterButtons();
    setupGroupsRefreshButton();
    // Setup friend activity filter
    setupFriendActivityFilter();
    
    // Apply the current online friends thumbnail shape on initial load
    window.API.getConfig().then(config => {
        const shape = config.OnlineFriendsThumbnailShape || 'rounded';
        applyOnlineFriendsThumbnailShape(shape);
    }).catch(error => {
        // Fallback to default shape if config fails
        applyOnlineFriendsThumbnailShape('rounded');
    });
    
    // Update mature content setting after authentication
    updateMatureContentSetting();
});

// Handle automatic update notifications from backend
window.API.onUpdateAvailable((_event, updateInfo) => {
    log('Update available notification received from backend');
    log(updateInfo);
    promptUpdate(updateInfo);
});

// Download progress modal variables
let downloadProgressModal = null;
let downloadProgressBar = null;
let downloadProgressContainer = null;
let downloadProgressText = null;
let downloadProgressSize = null;
let downloadProgressStatus = null;

// Helper function to format file size
function formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

// Create download progress modal
function createDownloadProgressModal(fileName) {
    downloadProgressModal = createElement('div', { className: 'prompt download-progress-modal' });
    
    const modalTitle = createElement('div', { 
        className: 'prompt-title', 
        textContent: 'Downloading Update' 
    });
    
    const modalContent = createElement('div', { className: 'prompt-text download-progress-content' });
    
    // File name display
    const fileNameDisplay = createElement('div', {
        className: 'download-progress-file',
        textContent: `Downloading: ${fileName}`
    });
    
    // Progress bar container
    downloadProgressContainer = createElement('div', { 
        className: 'download-progress-bar-container',
        'data-progress': '0%'
    });
    downloadProgressBar = createElement('div', { 
        className: 'download-progress-bar'
    });
    downloadProgressContainer.appendChild(downloadProgressBar);
    
    // Progress details
    const progressDetails = createElement('div', { className: 'download-progress-details' });
    downloadProgressSize = createElement('div', { 
        className: 'download-progress-size',
        textContent: '0 B / 0 B'
    });
    downloadProgressStatus = createElement('div', { 
        className: 'download-progress-status',
        textContent: 'Preparing download...'
    });
    progressDetails.append(downloadProgressSize, downloadProgressStatus);
    
    modalContent.append(fileNameDisplay, downloadProgressContainer, progressDetails);
    downloadProgressModal.append(modalTitle, modalContent);
    openPrompt(downloadProgressModal);
}

// Update download progress
function updateDownloadProgress(progressData) {
    if (!downloadProgressBar || !downloadProgressModal) return;
    
    const { downloadedSize, totalSize, progress, fileName } = progressData;
    
    // Ensure progress is properly clamped between 0 and 100
    const clampedProgress = Math.min(Math.max(progress || 0, 0), 100);
    const roundedProgress = Math.round(clampedProgress);
    
    // Update progress bar width - use exact percentage for smoother animation
    downloadProgressBar.style.width = `${clampedProgress}%`;
    
    // Update the fixed percentage text in the center
    if (downloadProgressContainer) {
        downloadProgressContainer.setAttribute('data-progress', `${roundedProgress}%`);
    }
    
    // Update size display
    if (downloadProgressSize) {
        const downloadedFormatted = formatFileSize(downloadedSize || 0);
        const totalFormatted = formatFileSize(totalSize || 0);
        downloadProgressSize.textContent = `${downloadedFormatted} / ${totalFormatted}`;
    }
    
    // Update status
    if (downloadProgressStatus) {
        if (clampedProgress >= 100) {
            downloadProgressStatus.textContent = 'Download complete! Installing...';
            downloadProgressStatus.classList.add('download-progress-complete');
        } else {
            downloadProgressStatus.textContent = 'Downloading...';
        }
    }
}

// Handle download started event
window.API.onUpdateDownloadStarted((_event, data) => {
    log('Update download started:', data);
    createDownloadProgressModal(data.fileName);
});

// Handle download progress event
window.API.onUpdateDownloadProgress((_event, progressData) => {
    updateDownloadProgress(progressData);
});

// Handle download complete event
window.API.onUpdateDownloadComplete((_event, data) => {
    log('Update download complete:', data);
    if (downloadProgressStatus) {
        downloadProgressStatus.textContent = 'Installing update...';
        downloadProgressStatus.classList.add('download-progress-complete');
    }
    // Modal will be closed when app restarts
});

// Handle dismiss update prompt event (when notification actions are used)
window.API.onDismissUpdatePrompt((_event) => {
    log('Dismissing update prompt due to notification action');
    const updatePrompt = document.querySelector('.prompt-layer .update-prompt');
    if (updatePrompt) {
        closePrompt(updatePrompt);
        log('Update prompt dismissed successfully');
    }
});

// Pages handling
window.API.onLoginPage((_event, availableCredentials) => {
    log('login page!');

    const availableCredentialsNode = document.querySelector('#login-available-credentials-wrapper');
    const newNodes = [];

    for (const availableCredential of availableCredentials) {
        const credentialNode = createElement('div', {
            className: 'login-credential-node',
            innerHTML:
                `<img src="img/ui/placeholder.png" data-hash="${escapeHtml(availableCredential.imageHash)}"/>
                <span class="login-credential-node--name">${apiTextHtml(availableCredential.Username)}</span>`,
            onClick: async () => {
                // Reveal the loading screen and hide the login page
                document.querySelector('.login-shade').style.display = 'none';
                document.querySelector('.loading-shade').style.display = 'flex';
                await window.API.authenticate(availableCredential.Username, availableCredential.AccessKey, true, true);
            },
        });
        const deleteCredentialButton = createElement('button', {
            className: 'login-credential-node--delete',
            innerHTML: '×',
            onClick: (event) => {
                event.stopPropagation();
                deleteCredentialButton.disabled = true;
                window.API.deleteCredentials(availableCredential.Username).then();
                credentialNode.remove();
            },
        });
        credentialNode.append(deleteCredentialButton);
        newNodes.push(credentialNode);
    }
    availableCredentialsNode.replaceChildren(...newNodes);

    document.querySelector('.login-shade').style.display = 'flex';
});

window.API.onHomePage((_event) => {
    swapNavPages('home');
    // Load friend categories when home page is ready
    loadFriendCategories();
    // Load world categories when home page is ready
    loadWorldCategories();
    // Setup friends text filter
    setupFriendsTextFilter();
    // Setup avatars text filter
    setupAvatarsTextFilter();
    // Setup worlds text filter
    setupWorldsTextFilter();
    // Setup friend activity filter
    setupFriendActivityFilter();
    
    // Clear friend activity filter on home page load
    const friendActivityFilter = document.querySelector('#friend-activity-filter');
    if (friendActivityFilter) {
        friendActivityFilter.value = '';
    }
    
    // Apply the current online friends thumbnail shape on initial load
    window.API.getConfig().then(config => {
        const shape = config.OnlineFriendsThumbnailShape || 'rounded';
        applyOnlineFriendsThumbnailShape(shape);
    }).catch(error => {
        // Fallback to default shape if config fails
        applyOnlineFriendsThumbnailShape('rounded');
    });
    
    // Update mature content setting after authentication
    updateMatureContentSetting();
});


// Navbar Control Logic
document.querySelectorAll('.navbar-button').forEach((e) => {
    e.addEventListener('click', () => {
        // Skip the profile button since it has its own click handler
        if (e.classList.contains('profile-navbar-button')) return;
        swapNavPages(e.dataset.page);
    });
});

// Friends Page & Online Sidebar
// -----------------------------

// Get user detailed info, images will be sent later via: window.API.onImageLoaded, check data.js for the structure
// const user = await window.API.getUserById(userId);

// Get active worlds, images will be sent later via: window.API.onImageLoaded, check data.js for the structure
// const worlds = await window.API.getWorldsActive();

// Get world detailed info, images will be sent later via: window.API.onImageLoaded, check data.js for the structure
// const world = await window.API.getWorldById(worldId);

// Get instance detailed info, images will be sent later via: window.API.onImageLoaded, check data.js for the structure
// const instance = await window.API.getInstanceById(instanceId);

window.API.onGetActiveUser((_event, activeUser) => {
    log('Active User!');
    log(activeUser);

    // Reset user content cache when switching users to prevent showing previous user's content
    resetUserContentCache();

    // Store the current active user for filtering purposes
    currentActiveUser = activeUser;
    
    // Initialize the friends module with dependencies
    initializeFriendsModule({
        currentActiveUser,
        ShowDetailsWrapper,
        DetailsType
    });

    // Initialize the groups module with dependencies
    initializeGroupsModule({
        ShowDetailsWrapper,
        DetailsType
    });
    setCurrentUserId(activeUser.id);

    // Update the current active user in the friends module
    updateCurrentActiveUser(activeUser);

    // Set profile picture for profile navbar button
    const profileButton = document.querySelector('.profile-navbar-button');
    if (profileButton) {
        profileButton.setAttribute('data-hash', activeUser.imageHash);
        profileButton.style.backgroundImage = 'url(img/ui/placeholder.png)';
        profileButton.onclick = () => ShowDetailsWrapper(DetailsType.User, activeUser.id);
    }
});

// Add image loading handler
window.API.onImageLoaded((_event, imageData) => {
    const { imageHash } = imageData;
    if (!imageHash) return;

    // Mark the hash as servable so getCachedImage() returns the protocol URL.
    markImageReady(imageHash);

    const imageUrl = `cvr-image://${imageHash}`;

    // Update all elements with matching data-hash
    document.querySelectorAll(`[data-hash="${CSS.escape(imageHash)}"]`).forEach(element => {
        if (element.classList.contains('profile-navbar-button')) {
            element.style.backgroundImage = `url('${imageUrl}')`;
        } else if (element.tagName === 'IMG') {
            element.src = imageUrl;
        } else if (element.classList.contains('thumbnail-container')) {
            // For thumbnail containers using background images
            element.style.backgroundImage = `url('${imageUrl}')`;
            element.style.backgroundSize = 'cover';
        }
    });
});

// Helper function to add tabs for a specific entity type




// Create a wrapper function that provides dependencies to the ShowDetails function
function createShowDetailsWrapper() {
    return (entityType, entityId) => {
        // Track if we're opening world details
        if (entityType === DetailsType.World) {
            currentWorldDetailsId = entityId;
        } else {
            currentWorldDetailsId = null;
        }
        
        const dependencies = {
            currentActiveUser,
            activeInstances,
            loadTabContentCallback: loadTabContent,
            createElement,
            pushToast,
            window: window.API,
            onClose: () => {
                // Clear the current world details ID when the window is closed
                currentWorldDetailsId = null;
            }
        };
        return ShowDetails(entityType, entityId, dependencies);
    };
}

// Create the wrapper instance
const ShowDetailsWrapper = createShowDetailsWrapper();

// Function to load content for each tab
async function loadTabContent(tab, entityId) {
    if (tab === 'description') {
        const descriptionContainer = document.querySelector('#description-tab .description-container');
        if (!descriptionContainer) return;

        descriptionContainer.innerHTML = '<div class="loading-indicator">Loading...</div>';

        try {
            // Determine entity type and get appropriate data
            let entityInfo;
            const currentEntityType = getCurrentEntityType(entityId);
            
            if (currentEntityType === 'avatar') {
                entityInfo = await window.API.getAvatarById(entityId);
            } else if (currentEntityType === 'prop') {
                entityInfo = await window.API.getPropById(entityId);
            } else if (currentEntityType === 'world') {
                entityInfo = await window.API.getWorldById(entityId);
            }

            const description = entityInfo?.description || '';
            const tags = entityInfo?.tags || [];
            
            // Create tags HTML if tags exist
            let tagsHtml = '';
            if (tags.length > 0) {
                const tagElements = tags.map(tag => 
                    `<span class="content-tag">${apiTextHtml(tag)}</span>`
                ).join('');
                tagsHtml = `
                    <div class="tags-section">
                        <h4>Tags</h4>
                        <div class="tags-container">${tagElements}</div>
                    </div>
                `;
            }
            
            // Create description content
            descriptionContainer.innerHTML = `
                <div class="description-content">
                    ${description ? 
                        `<div class="description-text">${apiTextHtml(description)}</div>` :
                        `<div class="description-placeholder">No description available</div>`
                    }
                    ${tagsHtml}
                </div>
            `;
        } catch (error) {
            descriptionContainer.innerHTML = `<div class="error-message">Error loading description</div>`;
            log('Error loading description:', error);
        }
        return;
    }

    if (tab === 'shares') {
        // Load shares using the shares module
        loadShares(entityId, createElement);
        return;
    }

    if (tab === 'categories') {
        // Load categories manager for My Profile
        loadCategoriesManager();
        return;
    }

    if (tab === 'bio') {
        const bioContainer = document.querySelector('#bio-tab .bio-container');
        if (!bioContainer) return;

        bioContainer.innerHTML = '<div class="loading-indicator">Loading...</div>';

        try {
            const userInfo = await window.API.getUserById(entityId);
            const bioContent = userInfo.profileBio || '';
            const isMyProfile = currentActiveUser && entityId === currentActiveUser.id;

            const renderDisplay = () => {
                if (isMyProfile) {
                    bioContainer.innerHTML = `
                        <div class="bio-content">
                            ${bioContent ?
                                `<p class="bio-text">${apiTextHtml(bioContent)}</p>` :
                                `<p class="bio-placeholder">No bio added</p>`
                            }
                        </div>
                        <button class="edit-bio-button">
                            <span class="material-symbols-outlined">edit</span>
                            ${bioContent ? 'Edit Bio' : 'Add Bio'}
                        </button>
                    `;

                    const editButton = bioContainer.querySelector('.edit-bio-button');
                    editButton.onclick = () => {
                        const editForm = createElement('div', {
                            className: 'bio-edit-form',
                            innerHTML: `
                                <textarea class="bio-textarea" maxlength="512" placeholder="Tell others about yourself...">${apiTextHtml(bioContent)}</textarea>
                                <div class="bio-edit-buttons">
                                    <button class="save-bio-button">
                                        <span class="material-symbols-outlined">save</span>
                                        Save
                                    </button>
                                    <button class="cancel-bio-button">
                                        <span class="material-symbols-outlined">close</span>
                                        Cancel
                                    </button>
                                </div>
                            `
                        });

                        bioContainer.innerHTML = '';
                        bioContainer.appendChild(editForm);

                        const textarea = editForm.querySelector('.bio-textarea');
                        textarea.focus();

                        const saveButton = editForm.querySelector('.save-bio-button');
                        const cancelButton = editForm.querySelector('.cancel-bio-button');

                        saveButton.onclick = async () => {
                            const newBio = textarea.value.trim();
                            saveButton.disabled = true;
                            cancelButton.disabled = true;
                            try {
                                await window.API.setMyProfileBio(newBio);
                                loadTabContent('bio', entityId);
                                pushToast('Bio saved', 'confirm');
                            } catch (error) {
                                log('Failed to save bio:');
                                log(error);
                                pushToast('Failed to save bio', 'error');
                                saveButton.disabled = false;
                                cancelButton.disabled = false;
                            }
                        };

                        cancelButton.onclick = () => {
                            loadTabContent('bio', entityId);
                        };
                    };
                } else {
                    bioContainer.innerHTML = `
                        <div class="bio-content">
                            ${bioContent ?
                                `<p class="bio-text">${apiTextHtml(bioContent)}</p>` :
                                `<p class="bio-placeholder">This user hasn't written a bio yet.</p>`
                            }
                        </div>
                    `;
                }
            };

            renderDisplay();
        } catch (error) {
            bioContainer.innerHTML = `<div class="error-message">Error loading bio</div>`;
            log('Error loading bio:', error);
        }
        return;
    }

    if (tab === 'notes') {
        const notesContainer = document.querySelector('#notes-tab .notes-container');
        if (!notesContainer) return;

        notesContainer.innerHTML = '<div class="loading-indicator">Loading...</div>';

        try {
            // Get user info to access the note
            const userInfo = await window.API.getUserById(entityId);
            const noteContent = userInfo.note || '';
            
            // Create notes container
            notesContainer.innerHTML = `
                <div class="notes-content">
                    ${noteContent ? 
                        `<p class="note-text">${apiTextHtml(noteContent)}</p>` :
                        `<p class="note-placeholder">No note added</p>`
                    }
                </div>
                <button class="edit-note-button">
                    <span class="material-symbols-outlined">edit</span>
                    ${noteContent ? 'Edit Note' : 'Add Note'}
                </button>
            `;

            // Add click handler for edit button
            const editButton = notesContainer.querySelector('.edit-note-button');
            editButton.onclick = () => {
                // Create edit form
                const editForm = createElement('div', {
                    className: 'note-edit-form',
                    innerHTML: `
                        <textarea class="note-textarea" placeholder="Enter your note here...">${apiTextHtml(noteContent)}</textarea>
                        <div class="note-edit-buttons">
                            <button class="save-note-button">
                                <span class="material-symbols-outlined">save</span>
                                Save
                            </button>
                            <button class="cancel-note-button">
                                <span class="material-symbols-outlined">close</span>
                                Cancel
                            </button>
                        </div>
                    `
                });

                // Replace the entire notes container content with the edit form
                notesContainer.innerHTML = '';
                notesContainer.appendChild(editForm);

                // Focus the textarea
                const textarea = editForm.querySelector('.note-textarea');
                textarea.focus();

                // Add save handler
                const saveButton = editForm.querySelector('.save-note-button');
                saveButton.onclick = async () => {
                    const newNote = textarea.value.trim();
                    try {
                        await window.API.setFriendNote(entityId, newNote);
                        // Reload the tab content to show updated note
                        loadTabContent('notes', entityId);
                        pushToast('Note saved successfully', 'confirm');
                    } catch (error) {
                        pushToast('Failed to save note', 'error');
                    }
                };

                // Add cancel handler
                const cancelButton = editForm.querySelector('.cancel-note-button');
                cancelButton.onclick = () => {
                    // Reload the tab content to revert changes
                    loadTabContent('notes', entityId);
                };
            };
        } catch (error) {
            notesContainer.innerHTML = `<div class="error-message">Error loading note</div>`;
            log('Error loading note:', error);
        }
        return;
    }

    if (tab === 'adv-settings') {
        // Load Advanced Avatar Settings using the AAS module
        const { loadAdvancedAvatarSettings } = await import('./astrolib/advanced_avatar_settings.js');
        loadAdvancedAvatarSettings(entityId);
        return;
    }

    // Determine the current entity type to use the correct grid class
    const currentEntityType = getCurrentEntityType(entityId);
    let entityClassPrefix = 'user-details'; // Default fallback
    
    // Map current entity type to class prefix
    switch (currentEntityType) {
        case 'avatar':
            entityClassPrefix = 'avatar-details';
            break;
        case 'prop':
            entityClassPrefix = 'prop-details';
            break;
        case 'world':
            entityClassPrefix = 'world-details';
            break;
        case 'instance':
            entityClassPrefix = 'instance-details';
            break;
        default:
            entityClassPrefix = 'user-details';
            break;
    }

    const grid = document.querySelector(`#${tab}-tab .${entityClassPrefix}-grid`);
    if (!grid) return;

    grid.dataset.view = 'double';
    grid.innerHTML = '<div class="loading-indicator">Loading...</div>';

    try {
        let items = [];
        switch (tab) {
            case 'avatars':
                items = await window.API.getUserPublicAvatars(entityId);
                break;
            case 'props':
                items = await window.API.getUserPublicProps(entityId);
                break;
            case 'worlds':
                items = await window.API.getUserPublicWorlds(entityId);
                break;
            case 'users': {
                // Get instance info to access the members
                const instanceInfo = await window.API.getInstanceById(entityId);
                const members = instanceInfo.members || [];

                // For group instances, cross-reference members with the group's
                // moderators list so each user can be tagged with their actual
                // rank (Owner / Moderator / Trial) instead of a generic "User".
                const roleById = {};
                for (const mod of (instanceInfo.group?.moderators ?? [])) {
                    if (mod?.id && mod?.role) roleById[mod.id] = mod.role;
                }

                // Annotate and sort: Admin > Moderator > Trial > regular User,
                // alphabetical (case-insensitive) within each rank.
                const rankOrder = { Admin: 0, Moderator: 1, Trial: 2 };
                items = members
                    .map(m => ({ ...m, groupRole: roleById[m.id] || null }))
                    .sort((a, b) => {
                        const ra = a.groupRole ? (rankOrder[a.groupRole] ?? 99) : 99;
                        const rb = b.groupRole ? (rankOrder[b.groupRole] ?? 99) : 99;
                        if (ra !== rb) return ra - rb;
                        return (a.name || '').toLowerCase().localeCompare((b.name || '').toLowerCase());
                    });
                break;
            }
            case 'instances':
                // For worlds, get active instances using this world
                // Filter the global active instances by world ID
                items = activeInstances.filter(instance => instance.world?.id === entityId) || [];
                break;
            case 'groups': {
                const groupsData = await window.API.getUserGroups(entityId);
                items = [
                    ...(groupsData?.owned || []),
                    ...(groupsData?.member || []),
                ];
                break;
            }
            case 'stats':
                // Stats tab is disabled, but we'll keep this case for future implementation
                grid.innerHTML = '<div class="no-items-message">Stats feature coming soon!</div>';
                return;
        }

        // Clear loading indicator
        grid.innerHTML = '';

        // If no items, show message
        if (items.length === 0) {
            grid.innerHTML = `<div class="no-items-message">No ${tab} found</div>`;
            return;
        }

        // Create and append items to grid
        items.forEach(item => {
            // Add type-specific content
            let additionalInfo = '';
            let icon = '';

            switch (tab) {
                case 'avatars':
                    icon = 'emoji_people';
                    additionalInfo = `
                        <div class="card-detail">
                            <span class="material-symbols-outlined">${icon}</span>Avatar
                        </div>`;
                    break;
                case 'props':
                    icon = 'view_in_ar';
                    additionalInfo = `
                        <div class="card-detail">
                            <span class="material-symbols-outlined">${icon}</span>Prop
                        </div>`;
                    break;
                case 'worlds': {
                    icon = 'language';
                    // Add player count if available
                    const playerCount = item.playerCount ?
                        `<div class="player-count-indicator">
                            <span class="material-symbols-outlined">group</span>${escapeHtml(item.playerCount)}
                        </div>` : '';
                    additionalInfo = `
                        ${playerCount}
                        <div class="card-detail">
                            <span class="material-symbols-outlined">${icon}</span>World
                        </div>`;
                    break;
                }
                case 'instances': {
                    icon = 'public';
                    // Add privacy indicator
                    const privacyIcon = item.privacy === 'Public' ? 'public' : 'group';
                    const privacyLabel = item.privacy || 'Unknown';
                    
                    // Add player count
                    const playerCount = `<div class="player-count-indicator">
                        <span class="material-symbols-outlined">group</span>${escapeHtml(item.currentPlayerCount || 0)}/${escapeHtml(item.maxPlayer || '?')}
                    </div>`;
                    
                    // Add region indicator
                    const regionIndicator = item.region ? 
                        `<div class="region-indicator">
                            <div class="region-${escapeHtml(item.region)}"></div>${escapeHtml(item.region.toUpperCase())}
                        </div>` : '';
                    
                    additionalInfo = `
                        ${playerCount}
                        ${regionIndicator}
                        <div class="card-detail">
                            <span class="material-symbols-outlined">${privacyIcon}</span>${apiTextHtml(privacyLabel)}
                        </div>`;
                    break;
                }
                case 'groups':
                    icon = 'group';
                    additionalInfo = `
                        <div class="card-detail">
                            <span class="material-symbols-outlined">${icon}</span>${escapeHtml(item.memberCount || 0)} members
                        </div>`;
                    break;
                case 'users': {
                    // Default rendering — regular user with no group role.
                    let roleLabel = 'User';
                    let roleIcon = 'person';
                    switch (item.groupRole) {
                        case 'Admin':     roleLabel = 'Admin';     roleIcon = 'shield_person'; break;
                        case 'Moderator': roleLabel = 'Moderator'; roleIcon = 'shield'; break;
                        case 'Trial':     roleLabel = 'Trial';     roleIcon = 'school'; break;
                    }
                    icon = roleIcon;
                    additionalInfo = `
                        <div class="friend-indicator" ${item.isFriend ? '' : 'hidden'}>
                            <span class="material-symbols-outlined">group</span>Friend
                        </div>
                        <div class="blocked-indicator" ${item.isBlocked ? '' : 'hidden'}>
                            <span class="material-symbols-outlined">block</span>Blocked
                        </div>
                        <div class="card-detail">
                            <span class="material-symbols-outlined">${icon}</span>${roleLabel}
                        </div>`;
                    break;
                }
            }

            // Special handling for instance cards
            if (tab === 'instances') {
                // Create user icons for instance members
                let userIconsHtml = '';
                if (item.members && item.members.length > 0) {
                    const maxVisibleIcons = 24;
                    const visibleMembers = item.members.slice(0, maxVisibleIcons);
                    const remainingCount = item.members.length - maxVisibleIcons;
                    
                    userIconsHtml = `<div class="instance-card-user-icons">`;
                    visibleMembers.forEach(member => {
                        const memberImgSrc = getCachedImage(member.imageHash);
                        const memberClasses = member.isFriend ? 'instance-user-icon friend' : 'instance-user-icon';
                        const blockedClass = member.isBlocked ? ' blocked' : '';
                        userIconsHtml += `<img src="${escapeHtml(memberImgSrc)}" class="${memberClasses}${blockedClass}" data-hash="${escapeHtml(member.imageHash)}" data-member-id="${escapeHtml(member.id)}" data-tooltip="${apiTextHtml(member.name)}" />`;
                    });
                    
                    if (remainingCount > 0) {
                        userIconsHtml += `<div class="instance-user-icon-remainder">+${remainingCount}</div>`;
                    }
                    userIconsHtml += `</div>`;
                }

                const itemNode = createElement('div', {
                    className: 'card-node instance-card-node',
                    innerHTML: `
                        <div class="thumbnail-container instance-thumbnail">
                            <img src="img/ui/placeholder.png" data-hash="${escapeHtml(item.world?.imageHash)}" class="hidden"/>
                            <div class="instance-overlay">
                                ${userIconsHtml}
                            </div>
                        </div>
                        <div class="card-content">
                            <p class="card-name">${apiTextHtml(item.name || 'Unknown Instance')}</p>
                            <p class="card-description">${apiTextHtml(item.world?.name || '')}</p>
                            ${additionalInfo}
                        </div>
                    `,
                    onClick: () => ShowDetailsWrapper(DetailsType.Instance, item.id),
                });

                // Set blurred world background for instance cards
                const thumbnailContainer = itemNode.querySelector('.thumbnail-container');
                const worldImgSrc = getCachedImage(item.world?.imageHash);
                thumbnailContainer.style.backgroundImage = `url('${worldImgSrc}')`;
                thumbnailContainer.style.backgroundSize = 'cover';
                thumbnailContainer.dataset.hash = item.world?.imageHash;

                grid.appendChild(itemNode);
            } else {
                // Regular card handling for other types
                const itemNode = createElement('div', {
                    className: 'card-node',
                    innerHTML: `
                        <div class="thumbnail-container">
                            <img src="img/ui/placeholder.png" data-hash="${escapeHtml(item.imageHash)}" class="hidden"/>
                        </div>
                        <div class="card-content">
                            <p class="card-name">${apiTextHtml(item.name)}</p>
                            <p class="card-description">${apiTextHtml(item.description || '')}</p>
                            ${additionalInfo}
                        </div>
                    `,
                    onClick: () => {
                        switch (tab) {
                            case 'avatars':
                                ShowDetailsWrapper(DetailsType.Avatar, item.id);
                                break;
                            case 'props':
                                ShowDetailsWrapper(DetailsType.Prop, item.id);
                                break;
                            case 'worlds':
                                ShowDetailsWrapper(DetailsType.World, item.id);
                                break;
                            case 'groups':
                                showGroupDetails(item.id);
                                break;
                            case 'users':
                                ShowDetailsWrapper(DetailsType.User, item.id);
                                break;
                        }
                    },
                });

                if (tab === 'users') itemNode.dataset.memberId = item.id;
                // Set placeholder background image
                const thumbnailContainer = itemNode.querySelector('.thumbnail-container');
                setImageSource(thumbnailContainer, item.imageHash, true);

                grid.appendChild(itemNode);
            }
        });
    } catch (error) {
        grid.innerHTML = `<div class="error-message">Error loading ${tab}</div>`;
        log(`Error loading ${tab}:`, error);
    }
}

// Patch the current profile and member badges without reloading tabs or editors.
window.API.onRelationshipsChanged((_event, changes) => {
    const byId = new Map(changes.map(change => [change.id, change]));
    const profile = document.querySelector('[data-profile-id]');
    const flags = byId.get(profile?.dataset.profileId);
    if (flags) profile.dispatchEvent(new CustomEvent('relationship-change', { detail: flags }));

    document.querySelectorAll('[data-member-id]').forEach(element => {
        const change = byId.get(element.dataset.memberId);
        if (!change) return;
        if (element.matches('.instance-user-icon')) {
            element.classList.toggle('friend', change.isFriend);
            element.classList.toggle('blocked', change.isBlocked);
        } else {
            element.querySelector('.friend-indicator').hidden = !change.isFriend;
            element.querySelector('.blocked-indicator').hidden = !change.isBlocked;
        }
    });
});

window.API.onFriendsRefresh((_event, friends, isRefresh) => {
    handleFriendsRefresh(friends, isRefresh);
    
    // Apply the current online friends thumbnail shape after friends are refreshed
    window.API.getConfig().then(config => {
        const shape = config.OnlineFriendsThumbnailShape || 'rounded';
        applyOnlineFriendsThumbnailShape(shape);
    }).catch(error => {
        // Fallback to default shape if config fails
        applyOnlineFriendsThumbnailShape('rounded');
    });
});

// Friends text filter is now handled by setupFriendsTextFilter in user_content module

// Janky Search
// -----------------------------
const searchBar = document.getElementById('search-bar');
searchBar.addEventListener('keypress', async (event) => {
    const searchTerm = searchBar.value;

    // Ignore if the key pressed was not ENTER
    if (event.key !== 'Enter') { return; }

    event.preventDefault();

    // Helper function to validate GUID format
    const isValidGUID = (guid) => {
        return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(guid);
    };

    // Check if the search term starts with a prefix
    let prefix = null;
    let guidPart = null;

    if (searchTerm.startsWith('w+') // World
        || searchTerm.startsWith('a+') // Avatar
        || searchTerm.startsWith('p+') // Prop
        || searchTerm.startsWith('i+') // Instance
        || searchTerm.startsWith('u+') // User
        || searchTerm.startsWith('g+')) // Group
    {
        prefix = searchTerm.slice(0, 2); // Prefix
        if (prefix === 'i+') {
            guidPart = searchTerm; // Instance ID is special - pass the whole string including prefix :)))
        } else {
            guidPart = searchTerm.slice(2, 38); // GUID
            if (!isValidGUID(guidPart)) guidPart = null; // If the GUID is not valid, reset it
        }
    }

    // If the search is a valid GUID, show the details
    if (prefix !== null && guidPart !== null) {
        try {
            // Show loading state
            document.querySelector('.search-status').classList.add('hidden');
            document.querySelector('.search-no-results').classList.add('hidden');
            document.querySelector('.search-loading').classList.remove('hidden');
            hideAllSearchCategories();

            if (prefix === 'g+') {
                // Groups use their own overlay
                await showGroupDetails(guidPart);
            } else {
                const typeMap = {
                    'w+': DetailsType.World,
                    'a+': DetailsType.Avatar,
                    'p+': DetailsType.Prop,
                    'i+': DetailsType.Instance,
                    'u+': DetailsType.User
                };
                await ShowDetailsWrapper(typeMap[prefix], guidPart);
            }

            // Clear the search bar after successful search
            searchBar.value = '';

            // Hide loading state
            document.querySelector('.search-loading').classList.add('hidden');
            return;
        } catch (error) {
            pushToast('Failed to load details for the specified GUID', 'error');
            document.querySelector('.search-loading').classList.add('hidden');
            // Don't clear the search bar on error so user can fix their input
            return;
        }
    } else if (prefix !== null && guidPart === null) {
        // Invalid GUID format for non-instance prefixes
        pushToast('Invalid GUID format', 'error');
        return;
    }

    if (!searchTerm || searchTerm.length < 3) {
        document.querySelector('.search-status').classList.remove('hidden');
        document.querySelector('.search-no-results').classList.add('hidden');
        document.querySelector('.search-loading').classList.add('hidden');
        hideAllSearchCategories();
        return;
    }

    // Show loading state
    document.querySelector('.search-status').classList.add('hidden');
    document.querySelector('.search-no-results').classList.add('hidden');
    document.querySelector('.search-loading').classList.remove('hidden');
    hideAllSearchCategories();

    // Disable the search while we're fetching and populating the results
    searchBar.disabled = true;

    try {
        // Fetch the search results
        const results = await window.API.search(searchTerm);
        log('Searched!');
        log(results);

        // Types: avatar, prop, user, world
        //
        // results = [{
        //     type: 'prop',
        //     id: '5cb59af7-2d39-4ad4-9650-437d38ebd09d',
        //     name: 'Staff Of Cheese 1/3 Size (Free Grip)',
        //     imageUrl: 'https://files.abidata.io/user_content/spawnables/5cb59af7-2d39-4ad4-9650-437d38ebd09d/5cb59af7-2d39-4ad4-9650-437d38ebd09d.png',
        //     imageHash: '0ad531a3b6934292ecb5da1762b3f54ce09cc1b4'
        // }];

        const searchOutputUsers = document.querySelector('.search-output--users');
        const searchOutputWorlds = document.querySelector('.search-output--worlds');
        const searchOutputAvatars = document.querySelector('.search-output--avatars');
        const searchOutputProps = document.querySelector('.search-output--props');
        const searchOutputGroups = document.querySelector('.search-output--groups');

        const userResults = [];
        const worldsResults = [];
        const avatarResults = [];
        const propsResults = [];
        const groupResults = [];

        // Create the search result elements
        for (const result of results) {
            let additionalInfo = '';
            let badgeInfo = '';
            let rankInfo = '';
            let tagsList = '';
            let creatorInfo = '';

            // Add type-specific content based on available data
            switch (result.type) {
                case 'user':
                    // Check if user has a featured badge (this would be available in detailed data)
                    if (result.featuredBadge && result.featuredBadge.name && result.featuredBadge.name !== 'No badge featured') {
                        badgeInfo = `<div class="badge-indicator">
                            <span class="material-symbols-outlined">workspace_premium</span>
                            ${apiTextHtml(result.featuredBadge.name)}
                        </div>`;
                    }

                    // Display rank if available
                    rankInfo = result.rank ?
                        `<p class="creator-info"><span class="material-symbols-outlined">military_tech</span>Rank: ${apiTextHtml(result.rank)}</p>` : '';

                    additionalInfo = `
                        ${rankInfo}
                        <div class="search-result-detail">
                            <span class="material-symbols-outlined">account_circle</span>View Profile
                        </div>`;
                    break;

                case 'world':
                    // For worlds, we could have tags, player counts or other metadata
                    if (result.tags && result.tags.length > 0) {
                        const tagElements = result.tags.slice(0, 3).map(tag =>
                            `<span class="world-tag">${apiTextHtml(tag)}</span>`,
                        ).join('');

                        tagsList = `<div class="world-tags">${tagElements}</div>`;
                    }

                    // Show creator info if available
                    creatorInfo = result.author ?
                        `<p class="creator-info"><span class="material-symbols-outlined">person</span>By: ${apiTextHtml(result.author.name)}</p>` : '';

                    additionalInfo = `
                        ${creatorInfo}
                        ${tagsList}
                        <div class="search-result-detail">
                            <span class="material-symbols-outlined">travel_explore</span>Explore
                        </div>`;
                    break;

                case 'avatar':
                    // Show creator info if available
                    creatorInfo = result.author ?
                        `<p class="creator-info"><span class="material-symbols-outlined">person</span>By: ${apiTextHtml(result.author.name)}</p>` : '';

                    additionalInfo = `
                        ${creatorInfo}
                        <div class="search-result-detail">
                            <span class="material-symbols-outlined">person_outline</span>Avatar
                        </div>`;
                    break;

                case 'prop':
                    // Show creator info if available
                    creatorInfo = result.author ?
                        `<p class="creator-info"><span class="material-symbols-outlined">person</span>By: ${apiTextHtml(result.author.name)}</p>` : '';

                    additionalInfo = `
                        ${creatorInfo}
                        <div class="search-result-detail">
                            <span class="material-symbols-outlined">category</span>Prop
                        </div>`;
                    break;
            }

            let searchResult = createElement('div', {
                className: 'search-output--node',
                innerHTML: `
                    <div class="thumbnail-container">
                        <img src="img/ui/placeholder.png" data-hash="${escapeHtml(result.imageHash)}" class="hidden"/>
                    </div>
                    <div class="search-result-content">
                        <p class="search-result-name">${apiTextHtml(result.name)}</p>
                        <p class="search-result-type">${apiTextHtml(result.type)}</p>
                        ${badgeInfo}
                        ${additionalInfo}
                    </div>
                `,
            });

            // Set placeholder background image
            const thumbnailContainer = searchResult.querySelector('.thumbnail-container');
            thumbnailContainer.style.backgroundImage = 'url(\'img/ui/placeholder.png\')';
            thumbnailContainer.style.backgroundSize = 'cover';

            // Store the image hash for later loading
            thumbnailContainer.dataset.hash = result.imageHash;

            switch (result.type) {
                case 'user':
                    searchResult.onclick = () => ShowDetailsWrapper(DetailsType.User, result.id);
                    userResults.push(searchResult);
                    break;
                case 'world':
                    searchResult.onclick = () => ShowDetailsWrapper(DetailsType.World, result.id);
                    worldsResults.push(searchResult);
                    break;
                case 'avatar':
                    searchResult.onclick = () => ShowDetailsWrapper(DetailsType.Avatar, result.id);
                    avatarResults.push(searchResult);
                    break;
                case 'prop':
                    searchResult.onclick = () => ShowDetailsWrapper(DetailsType.Prop, result.id);
                    propsResults.push(searchResult);
                    break;
                default:
                    pushToast('Found a result with invalid type!', 'error');
            }
        }

        // Search groups locally (filter user's owned+joined groups by name)
        try {
            const myGroups = await window.API.getMyGroups();
            const allGroups = [
                ...(myGroups?.owned || []).map(g => ({ ...g, _ownership: 'owned' })),
                ...(myGroups?.member || []).map(g => ({ ...g, _ownership: 'joined' })),
            ];
            const searchLower = searchTerm.toLowerCase();
            const matchedGroups = allGroups.filter(g =>
                g.name && g.name.toLowerCase().includes(searchLower)
            );

            const groupRoleUpdateQueue = [];

            for (const group of matchedGroups) {
                const isOwned = group._ownership === 'owned';
                const groupNode = createElement('div', {
                    className: 'search-output--node',
                    innerHTML: `
                        <div class="thumbnail-container">
                            <img src="img/ui/placeholder.png" data-hash="${escapeHtml(group.imageHash || '')}" class="hidden"/>
                        </div>
                        <div class="search-result-content">
                            <p class="search-result-name">${apiTextHtml(group.name)}</p>
                            <p class="search-result-type">group</p>
                            <div class="search-result-detail">
                                <span class="material-symbols-outlined">group</span>${escapeHtml(group.memberCount || 0)} members
                            </div>
                            <div class="search-result-detail search-role-detail">
                                <span class="material-symbols-outlined">${isOwned ? 'shield' : 'login'}</span>${isOwned ? 'Owner' : 'Joined'}
                            </div>
                        </div>
                    `,
                });

                const thumbnailContainer = groupNode.querySelector('.thumbnail-container');
                thumbnailContainer.style.backgroundImage = 'url(\'img/ui/placeholder.png\')';
                thumbnailContainer.style.backgroundSize = 'cover';
                if (group.imageHash) {
                    thumbnailContainer.dataset.hash = group.imageHash;
                }

                groupNode.onclick = () => showGroupDetails(group.id);
                groupResults.push(groupNode);

                if (!isOwned && currentActiveUser?.id) {
                    groupRoleUpdateQueue.push({ groupId: group.id, node: groupNode });
                }
            }

            // Resolve actual roles for joined groups in the background
            const { findMyRole, getRoleIcon } = await import('./astrolib/groups.js');
            for (const { groupId, node } of groupRoleUpdateQueue) {
                try {
                    const role = await findMyRole(groupId, currentActiveUser.id);
                    if (role) {
                        const roleDetail = node.querySelector('.search-role-detail');
                        if (roleDetail) {
                            roleDetail.innerHTML = `<span class="material-symbols-outlined">${getRoleIcon(role)}</span>${apiTextHtml(role)}`;
                        }
                    }
                } catch (_err) {
                    log(`Failed to resolve role for group ${groupId}`);
                }
            }
        } catch (_err) {
            log('Failed to search groups locally');
        }

        // Replace previous search results with the new ones
        searchOutputUsers.replaceChildren(...userResults);
        searchOutputWorlds.replaceChildren(...worldsResults);
        searchOutputAvatars.replaceChildren(...avatarResults);
        searchOutputProps.replaceChildren(...propsResults);
        searchOutputGroups.replaceChildren(...groupResults);

        // Show/hide categories based on results and uncollapse them
        toggleCategoryVisibility('.users-category', userResults.length > 0);
        toggleCategoryVisibility('.worlds-category', worldsResults.length > 0);
        toggleCategoryVisibility('.avatars-category', avatarResults.length > 0);
        toggleCategoryVisibility('.props-category', propsResults.length > 0);
        toggleCategoryVisibility('.groups-category', groupResults.length > 0);

        // Uncollapse all visible categories after search
        document.querySelectorAll('.search-output-category:not(.empty)').forEach(category => {
            category.classList.remove('collapsed');
        });

        // Add category counts to headers
        updateCategoryCount('.users-category', userResults.length);
        updateCategoryCount('.worlds-category', worldsResults.length);
        updateCategoryCount('.avatars-category', avatarResults.length);
        updateCategoryCount('.props-category', propsResults.length);
        updateCategoryCount('.groups-category', groupResults.length);

        // Show "no results" message if no results found
        const totalResults = userResults.length + worldsResults.length + avatarResults.length + propsResults.length + groupResults.length;
        if (totalResults === 0) {
            document.querySelector('.search-no-results').classList.remove('hidden');
        } else {
            document.querySelector('.search-no-results').classList.add('hidden');
        }
    } catch (error) {
        pushToast('Error performing search', 'error');
    } finally {
        // Hide loading state and re-enable search regardless of success/failure
        document.querySelector('.search-loading').classList.add('hidden');
        searchBar.disabled = false;
        applyTooltips();
    }
});

// Helper function to toggle category visibility
function toggleCategoryVisibility(categorySelector, isVisible) {
    const category = document.querySelector(categorySelector);
    if (isVisible) {
        category.classList.remove('empty');
    } else {
        category.classList.add('empty');
        category.classList.remove('collapsed');
    }
}

// Function to update category headers with result counts
function updateCategoryCount(categorySelector, count) {
    if (count > 0) {
        const categoryTitle = document.querySelector(`${categorySelector} h3 .category-title`);
        const existingCount = categoryTitle.querySelector('.category-count');

        if (existingCount) {
            existingCount.textContent = `\u00A0\u00A0(${count})`;
        } else {
            const countSpan = document.createElement('span');
            countSpan.className = 'category-count';
            countSpan.textContent = `\u00A0\u00A0(${count})`;
            categoryTitle.appendChild(countSpan);
        }
    }
}

// Function to handle random content discovery
async function handleRandomDiscovery() {
    const searchBar = document.getElementById('search-bar');
    const randomButton = document.getElementById('discover-random');
    
    // Show loading state
    document.querySelector('.search-status').classList.add('hidden');
    document.querySelector('.search-no-results').classList.add('hidden');
    document.querySelector('.search-loading').classList.remove('hidden');
    hideAllSearchCategories();

    // Disable the button and search bar while fetching
    randomButton.disabled = true;
    searchBar.disabled = true;

    try {
        // Fetch random content from all types with count of 16 each
        const [randomAvatars, randomWorlds, randomProps] = await Promise.all([
            window.API.getRandomAvatars(20),
            window.API.getRandomWorlds(20),
            window.API.getRandomProps(20)
        ]);

        log('Random content fetched!');
        log({ avatars: randomAvatars, worlds: randomWorlds, props: randomProps });

        // Get search output containers
        const searchOutputUsers = document.querySelector('.search-output--users');
        const searchOutputWorlds = document.querySelector('.search-output--worlds');
        const searchOutputAvatars = document.querySelector('.search-output--avatars');
        const searchOutputProps = document.querySelector('.search-output--props');

        const userResults = []; // No random users available
        const worldsResults = [];
        const avatarResults = [];
        const propsResults = [];

        // Process random avatars (convert to search result format)
        for (const avatar of randomAvatars) {
            const creatorInfo = avatar.author ? 
                `<p class="creator-info"><span class="material-symbols-outlined">person</span>By: ${apiTextHtml(avatar.author.name)}</p>` : '';

            const additionalInfo = `
                ${creatorInfo}
                <div class="search-result-detail">
                    <span class="material-symbols-outlined">person_outline</span>Avatar
                </div>`;

            let searchResult = createElement('div', {
                className: 'search-output--node',
                innerHTML: `
                    <div class="thumbnail-container">
                        <img src="img/ui/placeholder.png" data-hash="${escapeHtml(avatar.imageHash)}" class="hidden"/>
                    </div>
                    <div class="search-result-content">
                        <p class="search-result-name">${apiTextHtml(avatar.name)}</p>
                        <p class="search-result-type">avatar</p>
                        ${additionalInfo}
                    </div>
                `,
                onClick: () => ShowDetailsWrapper(DetailsType.Avatar, avatar.id),
            });

            // Set background image - use cached image if available, otherwise placeholder
            const thumbnailContainer = searchResult.querySelector('.thumbnail-container');
            const cachedImage = getCachedImage(avatar.imageHash);
            thumbnailContainer.style.backgroundImage = `url('${cachedImage}')`;
            thumbnailContainer.style.backgroundSize = 'cover';
            thumbnailContainer.dataset.hash = avatar.imageHash;

            avatarResults.push(searchResult);
        }

        // Process random worlds (convert to search result format)
        for (const world of randomWorlds) {
            // Handle tags if available
            let tagsList = '';
            if (world.tags && world.tags.length > 0) {
                const tagElements = world.tags.slice(0, 3).map(tag =>
                    `<span class="world-tag">${apiTextHtml(tag)}</span>`
                ).join('');
                tagsList = `<div class="world-tags">${tagElements}</div>`;
            }

            const creatorInfo = world.author ? 
                `<p class="creator-info"><span class="material-symbols-outlined">person</span>By: ${apiTextHtml(world.author.name)}</p>` : '';

            const additionalInfo = `
                ${creatorInfo}
                ${tagsList}
                <div class="search-result-detail">
                    <span class="material-symbols-outlined">travel_explore</span>Explore
                </div>`;

            let searchResult = createElement('div', {
                className: 'search-output--node',
                innerHTML: `
                    <div class="thumbnail-container">
                        <img src="img/ui/placeholder.png" data-hash="${escapeHtml(world.imageHash)}" class="hidden"/>
                    </div>
                    <div class="search-result-content">
                        <p class="search-result-name">${apiTextHtml(world.name)}</p>
                        <p class="search-result-type">world</p>
                        ${additionalInfo}
                    </div>
                `,
                onClick: () => ShowDetailsWrapper(DetailsType.World, world.id),
            });

            // Set background image - use cached image if available, otherwise placeholder
            const thumbnailContainer = searchResult.querySelector('.thumbnail-container');
            const cachedImage = getCachedImage(world.imageHash);
            thumbnailContainer.style.backgroundImage = `url('${cachedImage}')`;
            thumbnailContainer.style.backgroundSize = 'cover';
            thumbnailContainer.dataset.hash = world.imageHash;

            worldsResults.push(searchResult);
        }

        // Process random props (convert to search result format)
        for (const prop of randomProps) {
            const creatorInfo = prop.author ? 
                `<p class="creator-info"><span class="material-symbols-outlined">person</span>By: ${apiTextHtml(prop.author.name)}</p>` : '';

            const additionalInfo = `
                ${creatorInfo}
                <div class="search-result-detail">
                    <span class="material-symbols-outlined">category</span>Prop
                </div>`;

            let searchResult = createElement('div', {
                className: 'search-output--node',
                innerHTML: `
                    <div class="thumbnail-container">
                        <img src="img/ui/placeholder.png" data-hash="${escapeHtml(prop.imageHash)}" class="hidden"/>
                    </div>
                    <div class="search-result-content">
                        <p class="search-result-name">${apiTextHtml(prop.name)}</p>
                        <p class="search-result-type">prop</p>
                        ${additionalInfo}
                    </div>
                `,
                onClick: () => ShowDetailsWrapper(DetailsType.Prop, prop.id),
            });

            // Set background image - use cached image if available, otherwise placeholder
            const thumbnailContainer = searchResult.querySelector('.thumbnail-container');
            const cachedImage = getCachedImage(prop.imageHash);
            thumbnailContainer.style.backgroundImage = `url('${cachedImage}')`;
            thumbnailContainer.style.backgroundSize = 'cover';
            thumbnailContainer.dataset.hash = prop.imageHash;

            propsResults.push(searchResult);
        }

        // Replace previous search results with the random results
        searchOutputUsers.replaceChildren(...userResults);
        searchOutputWorlds.replaceChildren(...worldsResults);
        searchOutputAvatars.replaceChildren(...avatarResults);
        searchOutputProps.replaceChildren(...propsResults);

        // Show/hide categories based on results and uncollapse them
        toggleCategoryVisibility('.users-category', userResults.length > 0);
        toggleCategoryVisibility('.worlds-category', worldsResults.length > 0);
        toggleCategoryVisibility('.avatars-category', avatarResults.length > 0);
        toggleCategoryVisibility('.props-category', propsResults.length > 0);

        // Uncollapse all visible categories after fetching random content
        document.querySelectorAll('.search-output-category:not(.empty)').forEach(category => {
            category.classList.remove('collapsed');
        });

        // Add category counts to headers
        updateCategoryCount('.users-category', userResults.length);
        updateCategoryCount('.worlds-category', worldsResults.length);
        updateCategoryCount('.avatars-category', avatarResults.length);
        updateCategoryCount('.props-category', propsResults.length);

        // Clear the search bar to indicate this is random content, not search results
        searchBar.value = '';

        // Show "no results" message if no results found (shouldn't happen for random content)
        const totalResults = userResults.length + worldsResults.length + avatarResults.length + propsResults.length;
        if (totalResults === 0) {
            document.querySelector('.search-no-results').classList.remove('hidden');
        } else {
            document.querySelector('.search-no-results').classList.add('hidden');
        }

        pushToast('Random content loaded!', 'confirm');
    } catch (error) {
        pushToast('Error fetching random content', 'error');
        log('Error fetching random content:', error);
    } finally {
        // Hide loading state and re-enable controls regardless of success/failure
        document.querySelector('.search-loading').classList.add('hidden');
        randomButton.disabled = false;
        searchBar.disabled = false;
        applyTooltips();
    }
}

// Hide all search categories
function hideAllSearchCategories() {
    document.querySelectorAll('.search-output-category').forEach(category => {
        category.classList.add('empty');
        category.classList.remove('collapsed');

        // Reset category counts
        const countSpan = category.querySelector('.category-count');
        if (countSpan) countSpan.remove();
    });
}

// Add input event to handle search status message
searchBar.addEventListener('input', () => {
    if (searchBar.value.length === 0) {
        document.querySelector('.search-status').classList.remove('hidden');
        document.querySelector('.search-no-results').classList.add('hidden');
        document.querySelector('.search-loading').classList.add('hidden');
        hideAllSearchCategories();
    }
});

// Set up category toggling
document.querySelectorAll('.search-output-category h3').forEach(header => {
    header.addEventListener('click', () => {
        const category = header.closest('.search-output-category');
        if (!category.classList.contains('empty')) {
            category.classList.toggle('collapsed');
        }
    });
});

// Set up Random discover button
document.getElementById('discover-random').addEventListener('click', handleRandomDiscovery);

// Set up New Content discover button
document.getElementById('discover-new').addEventListener('click', handleNewContentDiscovery);

// Set up Recently Updated discover button
document.getElementById('discover-updated').addEventListener('click', handleRecentlyUpdatedDiscovery);

// Set up notifications section collapse toggle
document.querySelector('.home-requests .home-section-header').addEventListener('click', () => {
    const notificationsSection = document.querySelector('.home-requests');
    notificationsSection.classList.toggle('collapsed');
});

// Function to update notification count
function updateNotificationCount() {
    const notificationElements = document.querySelectorAll('.notification-item');
    const count = notificationElements.length;
    const countElement = document.getElementById('notification-count');
    
    if (count > 0) {
        countElement.textContent = count;
        countElement.style.display = 'inline-block';
    } else {
        countElement.style.display = 'none';
    }
}

// Function to setup friend activity filter event listener
function setupFriendActivityFilter() {
    const friendActivityFilter = document.querySelector('#friend-activity-filter');
    if (friendActivityFilter) {
        friendActivityFilter.addEventListener('input', () => {
            applyFriendActivityFilter();
        });
    }
}

// Function to apply friend activity filtering
function applyFriendActivityFilter() {
    const filterInput = document.querySelector('#friend-activity-filter');
    if (!filterInput) return;
    
    const filterText = filterInput.value.toLowerCase();
    const activityNodes = document.querySelectorAll('.friend-history-node');
    
    activityNodes.forEach(node => {
        // Get the friend name from the activity node
        const friendNameElement = node.querySelector('.friend-name-history');
        if (friendNameElement) {
            const friendName = friendNameElement.textContent.toLowerCase();
            
            // Check if the friend name includes the filter text
            const matchesFilter = filterText === '' || friendName.includes(filterText);
            
            if (matchesFilter) {
                node.style.display = '';
                node.classList.remove('filtered-item');
            } else {
                node.style.display = 'none';
                node.classList.add('filtered-item');
            }
        }
    });
}

// Active Instances
// -----------------------------
function parseActiveInstanceName(name, worldName) {
    const label = decodeHtmlEntities(name).trim();
    const world = decodeHtmlEntities(worldName).trim();
    if (!label || label === world) {
        return { title: world || 'Unknown World', id: '' };
    }

    // A known world boundary also handles custom IDs without a (#...) wrapper.
    if (world && label.startsWith(world) && /\s/.test(label[world.length])) {
        return { title: world, id: label.slice(world.length).trim() };
    }

    // Without a matching world, only split an identifiable trailing ID.
    const match = label.match(/^(.+)\s+(\(#[^()]+\))$/);
    return match ? { title: match[1].trimEnd(), id: match[2] } : { title: label, id: '' };
}

window.API.onActiveInstancesUpdate((_event, activeInstancesData) => {
    // Store active instances globally for use in world details
    activeInstances = activeInstancesData;
    
    // Update instance count for any currently open world details
    if (currentWorldDetailsId) {
        updateInstanceCount(currentWorldDetailsId, activeInstances);
    }
    
    const homeActivity = document.querySelector('.home-activity--activity-wrapper');

    // Sort instances: current user first, then friends (by friend count desc), then by total player count desc
    activeInstancesData.sort((a, b) => {
        const aHasCurrentUser = currentActiveUser && a.members.some(member => member.id === currentActiveUser.id);
        const bHasCurrentUser = currentActiveUser && b.members.some(member => member.id === currentActiveUser.id);
        
        // If one has the current user and the other doesn't, prioritize the one with current user
        if (aHasCurrentUser && !bHasCurrentUser) return -1;
        if (bHasCurrentUser && !aHasCurrentUser) return 1;
        
        const aFriendCount = a.members.filter(member => member.isFriend).length;
        const bFriendCount = b.members.filter(member => member.isFriend).length;
        
        // If one has friends and the other doesn't, prioritize the one with friends
        if (aFriendCount > 0 && bFriendCount === 0) return -1;
        if (bFriendCount > 0 && aFriendCount === 0) return 1;
        
        // If both have friends, sort by friend count (descending)
        if (aFriendCount > 0 && bFriendCount > 0) {
            return bFriendCount - aFriendCount;
        }
        
        // If neither has friends, sort by total player count (descending)
        return b.currentPlayerCount - a.currentPlayerCount;
    });

    // Create the search result elements
    const elementsOfResults = [];
    for (const result of activeInstancesData) {
        const elementsOfMembers = [];
        const elementsOfBlocked = [];
        const elementsOfCurrentUser = []; // Array to hold the current user's icon

        let friendCount = 0;
        for (const member of result.members) {
            let userIconSource = getCachedImage(member?.imageHash);
            let userIcon = createElement('img', {
                className: 'active-instance-node--user-icon',
                src: userIconSource,
                onClick: () => ShowDetailsWrapper(DetailsType.User, member.id),
            });
            userIcon.dataset.playerId = member.id;
            userIcon.dataset.hash = member.imageHash;
            userIcon.dataset.tooltip = decodeHtmlEntities(member.name);

            if (member.isBlocked) {
                userIcon.classList.add('active-instance-node--blocked');
                setRichTooltip(userIcon, `<span class="tooltip-blocked">${escapeHtml(userIcon.dataset.tooltip)} <small>(Blocked)</small></span>`);
                elementsOfBlocked.push(userIcon);
                continue;
            }

            // Check if this member is the current logged-in user
            if (currentActiveUser && member.id === currentActiveUser.id) {
                userIcon.classList.add('icon-is-you');
                setRichTooltip(userIcon, `${apiTextHtml(member.name)} <small style="color: rgba(255,255,255,0.6); font-size: 0.85em;">(You)</small>`);
                elementsOfCurrentUser.push(userIcon);
                continue;
            }
            
            if (member.isFriend) {
                userIcon.classList.add('icon-is-online');
                friendCount++;
                elementsOfMembers.push(userIcon);
                continue;
            }
            elementsOfMembers.push(userIcon);
        }

        const { title, id } = parseActiveInstanceName(result.name, result.world?.name);

        // Map instance privacy to proper display names and icons
        let privacyIcon = 'group';
        let privacyTooltip = 'Friends Instance';

        switch (result.privacy) {
            case 'Public':
                privacyIcon = 'public';
                privacyTooltip = 'Public Instance';
                break;
            case 'Friends':
                privacyIcon = 'group';
                privacyTooltip = 'Friends Only Instance';
                break;
            case 'FriendsOfFriends':
                privacyIcon = 'group';
                privacyTooltip = 'Friends of Friends Instance';
                break;
            case 'EveryoneCanInvite':
                privacyIcon = 'group_add';
                privacyTooltip = 'Everyone Can Invite Instance';
                break;
            case 'OwnerMustInvite':
                privacyIcon = 'person_add';
                privacyTooltip = 'Owner Must Invite Instance';
                break;
            case 'Group':
                privacyIcon = 'circles_ext';
                privacyTooltip = 'Group Instance';
                break;
            case 'GroupPlus':
                privacyIcon = 'circles_ext';
                privacyTooltip = 'Friends of Group Instance';
                break;
            case 'GroupPublic':
                privacyIcon = 'circles_ext';
                privacyTooltip = 'Group Public Instance';
                break;
            default:
                // For unknown privacy types, use a generic group icon
                privacyIcon = 'group';
                privacyTooltip = 'Friends Instance';
        }

        // Depending on whether it's a refresh or not the image might be already loaded
        const worldImageSource = getCachedImage(result?.world?.imageHash);

        // If no friends then no friend counter :'(

        let friendDisplay = friendCount ? `<span class="material-symbols-outlined">groups</span>${friendCount}` : '';

        const activeWorldUserIconWrapper = createElement('div', { className: 'active-instance-node--user-icon-wrapper' });
        activeWorldUserIconWrapper.append(...elementsOfCurrentUser, ...elementsOfMembers, ...elementsOfBlocked);

        let activeWorldNode = createElement('div', {
            className: 'active-instance-node',
            innerHTML:
                `<img class="active-instance-node--icon" src="${escapeHtml(worldImageSource)}" data-hash="${escapeHtml(result.world.imageHash)}"/>
                <div class="active-instance-node--heading">
                    <span class="active-instance-node--name"><span class="instance-privacy-type material-symbols-outlined" data-tooltip="${privacyTooltip}">${privacyIcon}</span>&nbsp;</span>
                    <span class="active-instance-node--id"></span>
                </div>
                <p class="active-instance-node--users" data-tooltip="Users In Instance"><span class="material-symbols-outlined">person</span>${escapeHtml(result.currentPlayerCount)}</p>
                <p class="active-instance-node--friends" data-tooltip="Friends In Instance">${friendDisplay}</p>`,
        });
        activeWorldNode.append(activeWorldUserIconWrapper);

        const instanceNameElement = activeWorldNode.querySelector('.active-instance-node--name');
        instanceNameElement.append(title);
        const flag = createElement('span', { className: `region-${result.region}` });
        activeWorldNode.querySelector('.active-instance-node--id').append(flag, id);

        // Add click handlers for instance name and thumbnail
        const instanceIconElement = activeWorldNode.querySelector('.active-instance-node--icon');
        
        instanceNameElement.style.cursor = 'pointer';
        instanceIconElement.style.cursor = 'pointer';
        
        instanceNameElement.onclick = () => ShowDetailsWrapper(DetailsType.Instance, result.id);
        instanceIconElement.onclick = () => ShowDetailsWrapper(DetailsType.Instance, result.id);

        elementsOfResults.push(activeWorldNode);
    }

    // Replace previous search results with the new ones
    const scrollTop = homeActivity.scrollTop;
    homeActivity.replaceChildren(...elementsOfResults);
    homeActivity.scrollTop = scrollTop;
    applyTooltips();
});

// User Stats Handler for the user count display
window.API.onUserStats((_event, userStats) => {
    const userCountElement = document.querySelector('.home-activity--user-count');
    if (userCountElement && userStats) {
        // Update the text content with the total count
        userCountElement.textContent = `${userStats.usersOnline.overall} Online`;
        
        // Create detailed tooltip with breakdown
        const tooltip = `
            <div class="user-stats-tooltip">
                <div class="user-stats-total">Total Online: ${escapeHtml(userStats.usersOnline.overall)}</div>
                <div class="user-stats-breakdown">
                    <div class="user-stats-item">
                        <span class="material-symbols-outlined">public</span>
                        Public: ${escapeHtml(userStats.usersOnline.public)}
                    </div>
                    <div class="user-stats-item">
                        <span class="material-symbols-outlined">group</span>
                        Private: ${escapeHtml(userStats.usersOnline.other)}
                    </div>
                    <div class="user-stats-item">
                        <span class="material-symbols-outlined">visibility_off</span>
                        Offline Instance: ${escapeHtml(userStats.usersOnline.notConnected)}
                    </div>
                </div>
            </div>
        `;
        setRichTooltip(userCountElement, tooltip);
        
        // Reapply tooltips to update the new tooltip
        applyTooltips();
    }
});

// =========================================================================
// Invites & Requests panel — section infrastructure.
//
// Each notification type lives in its own stable section so a re-render
// triggered by one type (e.g. accepting a group invite) can no longer
// reshuffle the other types. The section divs are inserted/removed lazily so
// the wrapper's :empty "No notifications" placeholder still works when
// nothing is pending.
// =========================================================================
const INVITE_SECTION_ORDER = ['friend-requests', 'invites', 'invite-requests', 'group-invites'];
const INVITE_SECTION_META = {
    'friend-requests': { label: 'Friend Requests', icon: 'person_add' },
    'invites':         { label: 'Instance Invites', icon: 'mail' },
    'invite-requests': { label: 'Invite Requests',  icon: 'pan_tool' },
    'group-invites':   { label: 'Group Invites',    icon: 'group' },
};

function getOrCreateInviteSection(sectionKey) {
    const wrapper = document.querySelector('.home-requests-wrapper');
    let section = wrapper.querySelector(`.notification-section[data-section="${sectionKey}"]`);
    if (section) return section;

    const meta = INVITE_SECTION_META[sectionKey];
    section = createElement('div', {
        className: 'notification-section',
        innerHTML: `
            <div class="notification-section-header">
                <span class="material-symbols-outlined notification-section-icon">${meta.icon}</span>
                <span class="notification-section-label">${meta.label}</span>
                <span class="notification-section-count"></span>
            </div>
            <div class="notification-section-body"></div>
        `,
    });
    section.dataset.section = sectionKey;

    // Insert ahead of the first existing section that comes later in the
    // canonical order. Falls back to append when this is the latest one.
    const myIndex = INVITE_SECTION_ORDER.indexOf(sectionKey);
    let placed = false;
    for (const sib of wrapper.querySelectorAll('.notification-section')) {
        const sibIndex = INVITE_SECTION_ORDER.indexOf(sib.dataset.section);
        if (sibIndex > myIndex) {
            wrapper.insertBefore(section, sib);
            placed = true;
            break;
        }
    }
    if (!placed) wrapper.appendChild(section);
    return section;
}

function clearInviteSection(sectionKey) {
    const section = document.querySelector(`.home-requests-wrapper .notification-section[data-section="${sectionKey}"]`);
    if (section) section.remove();
}

// Recompute the section's item count, updating the header badge — or remove
// the section entirely when it has nothing left so the empty wrapper falls
// back to its "No notifications" placeholder.
function finalizeInviteSection(sectionKey) {
    const section = document.querySelector(`.home-requests-wrapper .notification-section[data-section="${sectionKey}"]`);
    if (!section) return;
    const body = section.querySelector('.notification-section-body');
    const count = body.children.length;
    if (count === 0) {
        section.remove();
        return;
    }
    section.querySelector('.notification-section-count').textContent = `(${count})`;
}

let inviteRefreshId = 0;
window.API.onInvites(async (_event, invites) => {
    const refreshId = ++inviteRefreshId;
    log('Invites Received!');

    // Re-render only this section's contents; other sections stay put.
    clearInviteSection('invites');

    // Keep the dismissed-map aligned to the current pending set.
    pruneDismissedAgainstPending(dismissedInvites, new Set(invites.map(i => i?.id).filter(Boolean)));

    // Filter out dismissed invites
    const filteredInvites = invites.filter(invite => !isInviteDismissed(invite.id));
    
    if (filteredInvites.length < invites.length) {
        log(`Filtered out ${invites.length - filteredInvites.length} dismissed invites`);
    }

    // All invites in this refresh share the same join controls.
    let isChilloutVRRunning = false;
    if (filteredInvites.length) {
        try {
            isChilloutVRRunning = await window.API.isChilloutVRRunning();
        } catch (error) {
            log('Failed to check ChilloutVR status for invite notification:', error);
        }
        // A newer invite list may have arrived during the process check.
        if (refreshId !== inviteRefreshId) return;
    }

    // Create the invite notification elements
    for (const invite of filteredInvites) {
        const userImageNode = createElement('img', {
            className: 'notification-avatar',
            src: 'img/ui/placeholder.png',
            onClick: () => ShowDetailsWrapper(DetailsType.User, invite.user.id),
        });
        userImageNode.dataset.hash = invite.user.imageHash;

        const worldImageNode = createElement('img', {
            className: 'notification-world-thumbnail',
            src: 'img/ui/placeholder.png',
        });
        worldImageNode.dataset.hash = invite.world.imageHash;

        // Create dynamic join button(s) based on ChilloutVR running status
        const joinSplitButton = createElement('div', {
            className: 'notification-split-button',
        });

        if (isChilloutVRRunning) {
            // Show single "Join In-Game" button when CVR is running
            const joinInGameButton = createElement('button', {
                className: 'notification-action-button',
                innerHTML: '<span class="material-symbols-outlined">sports_esports</span>Join In-Game',
                onClick: async () => {
                    try {
                        if (!invite.instanceId) {
                            pushToast('Could not get instance ID from invite', 'error');
                            return;
                        }
                        
                        // When game is running, VR flag is ignored, so use false
                        const deepLink = generateInstanceJoinLink(invite.instanceId, false);
                        const success = await openDeepLink(deepLink);
                        if (success) {
                            pushToast('Joining instance...', 'confirm');
                            // Mark the invite as dismissed and remove the notification
                            markInviteDismissed(invite.id);
                            inviteNode.remove();
                            finalizeInviteSection('invites');
                            updateNotificationCount();
                        } else {
                            pushToast('Failed to open ChilloutVR. Make sure it\'s installed.', 'error');
                        }
                    } catch (error) {
                        log('Failed to join instance:', error);
                        pushToast('Failed to generate join link', 'error');
                    }
                },
            });
            joinSplitButton.appendChild(joinInGameButton);
        } else {
            // Show split buttons when CVR is not running
            // Join Desktop button (left side of split)
            const joinDesktopButton = createElement('button', {
                className: 'split-button-left',
                innerHTML: '<span class="material-symbols-outlined">desktop_windows</span>Desktop',
                onClick: async () => {
                    try {
                        if (!invite.instanceId) {
                            pushToast('Could not get instance ID from invite', 'error');
                            return;
                        }
                        
                        const deepLink = generateInstanceJoinLink(invite.instanceId, false);
                        const success = await openDeepLink(deepLink);
                        if (success) {
                            pushToast('Joining instance in Desktop mode...', 'confirm');
                            // Mark the invite as dismissed and remove the notification
                            markInviteDismissed(invite.id);
                            inviteNode.remove();
                            finalizeInviteSection('invites');
                            updateNotificationCount();
                        } else {
                            pushToast('Failed to open ChilloutVR. Make sure it\'s installed.', 'error');
                        }
                    } catch (error) {
                        log('Failed to join instance in desktop:', error);
                        pushToast('Failed to generate join link', 'error');
                    }
                },
            });

            // Join VR button (right side of split)
            const joinVRButton = createElement('button', {
                className: 'split-button-right',
                innerHTML: '<span class="material-symbols-outlined">view_in_ar</span>VR',
                onClick: async () => {
                    try {
                        if (!invite.instanceId) {
                            pushToast('Could not get instance ID from invite', 'error');
                            return;
                        }
                        
                        const deepLink = generateInstanceJoinLink(invite.instanceId, true);
                        const success = await openDeepLink(deepLink);
                        if (success) {
                            pushToast('Joining instance in VR mode...', 'confirm');
                            // Mark the invite as dismissed and remove the notification
                            markInviteDismissed(invite.id);
                            inviteNode.remove();
                            finalizeInviteSection('invites');
                            updateNotificationCount();
                        } else {
                            pushToast('Failed to open ChilloutVR. Make sure it\'s installed.', 'error');
                        }
                    } catch (error) {
                        log('Failed to join instance in VR:', error);
                        pushToast('Failed to generate join link', 'error');
                    }
                },
            });

            // Add both buttons to the split button container
            joinSplitButton.append(joinDesktopButton, joinVRButton);
        }

        // Create dismiss button for invites
        const dismissInviteButton = createElement('button', {
            className: 'notification-action-button notification-dismiss',
            innerHTML: '<span class="material-symbols-outlined">close</span>',
            tooltip: 'Dismiss Invite',
            onClick: () => {
                // Mark the invite as dismissed to prevent it from reappearing
                markInviteDismissed(invite.id);
                // Remove the notification from DOM
                inviteNode.remove();
                finalizeInviteSection('invites');
                // Update notification count
                updateNotificationCount();
                pushToast('Invite dismissed', 'info');
            },
        });

        const inviteNode = createElement('div', {
            className: 'notification-item notification-invite',
            innerHTML: `
                <div class="notification-content">
                    <div class="notification-main">
                        <div class="notification-text">
                            <span class="notification-sender" data-user-id="${escapeHtml(invite.user.id)}">${apiTextHtml(invite.user.name)}</span>
                            <span class="notification-message">invited you to join</span>
                        </div>
                        <div class="notification-target">
                            <div class="notification-world-info">
                                <span class="notification-world-name">${apiTextHtml(invite.instanceName)}</span>
                            </div>
                        </div>
                    </div>
                    <div class="notification-action">
                    </div>
                </div>
            `,
        });

        // Add click handler for sender name
        const senderElement = inviteNode.querySelector('.notification-sender');
        senderElement.addEventListener('click', () => ShowDetailsWrapper(DetailsType.User, invite.user.id));

        // Add the split button and dismiss button to the action area
        const actionArea = inviteNode.querySelector('.notification-action');
        actionArea.appendChild(joinSplitButton);
        actionArea.appendChild(dismissInviteButton);

        // Prepend the images
        const notificationContent = inviteNode.querySelector('.notification-content');
        notificationContent.insertBefore(userImageNode, notificationContent.firstChild);
        
        const worldInfo = inviteNode.querySelector('.notification-world-info');
        worldInfo.insertBefore(worldImageNode, worldInfo.firstChild);

        const sectionBody = getOrCreateInviteSection('invites').querySelector('.notification-section-body');
        sectionBody.appendChild(inviteNode);
    }

    finalizeInviteSection('invites');
    // Update notification count
    updateNotificationCount();
});

// Janky invite request listener
window.API.onInviteRequests((_event, requestInvites) => {
    log('Requests to Invite Received!');

    clearInviteSection('invite-requests');

    pruneDismissedAgainstPending(dismissedInviteRequests, new Set(requestInvites.map(r => r?.id).filter(Boolean)));

    // Filter out dismissed invite requests
    const filteredInviteRequests = requestInvites.filter(requestInvite => !isInviteRequestDismissed(requestInvite.id));
    
    if (filteredInviteRequests.length < requestInvites.length) {
        log(`Filtered out ${requestInvites.length - filteredInviteRequests.length} dismissed invite requests`);
    }

    // Create the invite request notification elements
    for (const requestInvite of filteredInviteRequests) {
        const userImageNode = createElement('img', {
            className: 'notification-avatar',
            src: 'img/ui/placeholder.png',
            onClick: () => ShowDetailsWrapper(DetailsType.User, requestInvite.sender.id),
        });
        userImageNode.dataset.hash = requestInvite.sender.imageHash;

        // Create dismiss button for invite requests
        const dismissInviteRequestButton = createElement('button', {
            className: 'notification-action-button notification-dismiss',
            innerHTML: '<span class="material-symbols-outlined">close</span>',
            tooltip: 'Dismiss Invite Request',
            onClick: () => {
                // Mark the invite request as dismissed to prevent it from reappearing
                markInviteRequestDismissed(requestInvite.id);
                // Remove the notification from DOM
                requestInviteNode.remove();
                finalizeInviteSection('invite-requests');
                // Update notification count
                updateNotificationCount();
                pushToast('Invite request dismissed', 'info');
            },
        });

        const requestInviteNode = createElement('div', {
            className: 'notification-item notification-invite-request',
            innerHTML: `
                <div class="notification-content">
                    <div class="notification-main">
                        <div class="notification-text">
                            <span class="notification-sender" data-user-id="${escapeHtml(requestInvite.sender.id)}">${apiTextHtml(requestInvite.sender.name)}</span>
                            <span class="notification-message">wants to join you</span>
                        </div>
                    </div>
                    <div class="notification-action">
                        <span class="notification-action-text">
                            <span class="material-symbols-outlined">videogame_asset</span>
                            Accept In Game
                        </span>
                        <div class="notification-action-buttons">
                        </div>
                    </div>
                </div>
            `,
        });

        // Add click handler for sender name
        const senderElement = requestInviteNode.querySelector('.notification-sender');
        senderElement.addEventListener('click', () => ShowDetailsWrapper(DetailsType.User, requestInvite.sender.id));

        // Add the dismiss button to the action buttons area
        const actionButtons = requestInviteNode.querySelector('.notification-action-buttons');
        actionButtons.appendChild(dismissInviteRequestButton);

        // Prepend the user image
        const notificationContent = requestInviteNode.querySelector('.notification-content');
        notificationContent.insertBefore(userImageNode, notificationContent.firstChild);

        const sectionBody = getOrCreateInviteSection('invite-requests').querySelector('.notification-section-body');
        sectionBody.appendChild(requestInviteNode);
    }

    finalizeInviteSection('invite-requests');
    // Update notification count
    updateNotificationCount();
});

// Janky friend request listener
window.API.onFriendRequests((_event, friendRequests) => {
    log('On Friend Requests received!');

    clearInviteSection('friend-requests');

    // Create the friend request notification elements
    for (const friendRequest of friendRequests) {
        const userImageNode = createElement('img', {
            className: 'notification-avatar',
            src: 'img/ui/placeholder.png',
            onClick: () => ShowDetailsWrapper(DetailsType.User, friendRequest.id),
        });
        userImageNode.dataset.hash = friendRequest.imageHash;

        // Create buttons
        const acceptButton = createElement('button', {
            className: 'notification-action-button notification-accept',
            innerHTML: '<span class="material-symbols-outlined">check</span>',
            tooltip: 'Accept Friend Request',
            onClick: async () => {
                try {
                    acceptButton.disabled = declineButton.disabled = true;
                    await window.API.acceptFriendRequest(friendRequest.id);
                } catch (error) {
                    pushToast('Could not confirm friend request acceptance', 'error');
                } finally {
                    acceptButton.disabled = declineButton.disabled = false;
                }
            },
        });

        const declineButton = createElement('button', {
            className: 'notification-action-button notification-decline',
            innerHTML: '<span class="material-symbols-outlined">close</span>',
            tooltip: 'Decline Friend Request',
            onClick: async () => {
                try {
                    acceptButton.disabled = declineButton.disabled = true;
                    await window.API.declineFriendRequest(friendRequest.id);
                } catch (error) {
                    pushToast('Failed to decline friend request', 'error');
                } finally {
                    acceptButton.disabled = declineButton.disabled = false;
                }
            },
        });

        const friendRequestNode = createElement('div', {
            className: 'notification-item notification-friend-request',
            innerHTML: `
                <div class="notification-content">
                    <div class="notification-main">
                        <div class="notification-text">
                            <span class="notification-sender" data-user-id="${escapeHtml(friendRequest.id)}">${apiTextHtml(friendRequest.name)}</span>
                            <span class="notification-message">sent you a friend request</span>
                        </div>
                    </div>
                    <div class="notification-action">
                        <div class="notification-action-buttons">
                        </div>
                    </div>
                </div>
            `,
        });

        // Add click handler for sender name
        const senderElement = friendRequestNode.querySelector('.notification-sender');
        senderElement.addEventListener('click', () => ShowDetailsWrapper(DetailsType.User, friendRequest.id));

        // Add the buttons to the action area
        const actionButtons = friendRequestNode.querySelector('.notification-action-buttons');
        actionButtons.append(acceptButton, declineButton);

        // Prepend the user image
        const notificationContent = friendRequestNode.querySelector('.notification-content');
        notificationContent.insertBefore(userImageNode, notificationContent.firstChild);

        const sectionBody = getOrCreateInviteSection('friend-requests').querySelector('.notification-section-body');
        sectionBody.appendChild(friendRequestNode);
        applyTooltips();
    }

    finalizeInviteSection('friend-requests');
    // Update notification count
    updateNotificationCount();
});

// Group invite listener — renders pending group invites as cards in the Invites & Requests section
window.API.onGroupInvitesUpdated((_event, payload) => {
    const invites = payload?.invites ?? [];
    log('Group Invites Received!');

    clearInviteSection('group-invites');

    pruneDismissedAgainstPending(dismissedGroupInvites, new Set(invites.map(i => i?.groupId).filter(Boolean)));

    const filteredInvites = invites.filter(invite => invite?.groupId && !isGroupInviteDismissed(invite.groupId));

    if (filteredInvites.length < invites.length) {
        log(`Filtered out ${invites.length - filteredInvites.length} dismissed group invites`);
    }

    for (const invite of filteredInvites) {
        const groupImageNode = createElement('img', {
            className: 'notification-avatar',
            src: 'img/ui/placeholder.png',
            onClick: () => showGroupDetails(invite.groupId),
        });
        groupImageNode.dataset.hash = invite.imageHash;

        // Accept: per the CVR backend, RequestJoinGroup also confirms a pending invite
        const acceptButton = createElement('button', {
            className: 'notification-action-button notification-accept',
            innerHTML: '<span class="material-symbols-outlined">check</span>',
            tooltip: 'Accept Group Invite',
            onClick: async () => {
                acceptButton.disabled = true;
                try {
                    await window.API.requestJoinGroup(invite.groupId);
                    pushToast(`Joined ${invite.groupName || 'group'}`, 'confirm');
                    markGroupInviteDismissed(invite.groupId);
                    groupInviteNode.remove();
                    finalizeInviteSection('group-invites');
                    updateNotificationCount();
                    // Re-fetch so the rest of the app (e.g. My Groups) reflects the change
                    window.API.refreshGroupInvites().catch(error => log('Failed to refresh group invites:', error));
                } catch (error) {
                    log('Failed to accept group invite:', error);
                    pushToast('Failed to accept group invite', 'error');
                    acceptButton.disabled = false;
                }
            },
        });

        const declineButton = createElement('button', {
            className: 'notification-action-button notification-decline',
            innerHTML: '<span class="material-symbols-outlined">close</span>',
            tooltip: 'Decline Group Invite',
            onClick: async () => {
                declineButton.disabled = true;
                try {
                    await window.API.declineGroupInvite(invite.groupId);
                    pushToast('Group invite declined', 'info');
                    markGroupInviteDismissed(invite.groupId);
                    groupInviteNode.remove();
                    finalizeInviteSection('group-invites');
                    updateNotificationCount();
                    window.API.refreshGroupInvites().catch(error => log('Failed to refresh group invites:', error));
                } catch (error) {
                    log('Failed to decline group invite:', error);
                    pushToast('Failed to decline group invite', 'error');
                    declineButton.disabled = false;
                }
            },
        });

        const groupName = invite.groupName || 'a group';
        const inviterName = invite.invitedByName || 'Someone';

        const groupInviteNode = createElement('div', {
            className: 'notification-item notification-group-invite',
            innerHTML: `
                <div class="notification-content">
                    <div class="notification-main">
                        <div class="notification-text">
                            <span class="notification-sender">${apiTextHtml(inviterName)}</span>
                            <span class="notification-message">invited you to</span>
                        </div>
                        <div class="notification-target">
                            <div class="notification-world-info">
                                <span class="material-symbols-outlined notification-world-icon">groups</span>
                                <span class="notification-world-name notification-group-name">${apiTextHtml(groupName)}</span>
                            </div>
                        </div>
                    </div>
                    <div class="notification-action">
                        <div class="notification-action-buttons"></div>
                    </div>
                </div>
            `,
        });

        // Make the group name clickable to open the group details overlay
        const groupNameElement = groupInviteNode.querySelector('.notification-group-name');
        groupNameElement.style.cursor = 'pointer';
        groupNameElement.addEventListener('click', () => showGroupDetails(invite.groupId));

        const actionButtons = groupInviteNode.querySelector('.notification-action-buttons');
        actionButtons.append(acceptButton, declineButton);

        const notificationContent = groupInviteNode.querySelector('.notification-content');
        notificationContent.insertBefore(groupImageNode, notificationContent.firstChild);

        const sectionBody = getOrCreateInviteSection('group-invites').querySelector('.notification-section-body');
        sectionBody.appendChild(groupInviteNode);
    }

    finalizeInviteSection('group-invites');
    applyTooltips();
    updateNotificationCount();
});

// Janky active user worlds
window.API.onGetActiveUserWorlds((_event, ourWorlds) => {
    handleWorldsRefresh(ourWorlds);
});

// Janky active user avatars
window.API.onGetActiveUserAvatars((_event, ourAvatars) => {
    handleAvatarsRefresh(ourAvatars);
});

// Janky active user props
window.API.onGetActiveUserProps((_event, ourProps) => {
    handlePropsRefresh(ourProps);
});

// Janky active user content failed
window.API.onActiveUserContentFailed((_event, contentType) => {
    handleUserContentFailed(contentType);
});

// Janky recent activity
window.API.onRecentActivityUpdate((_event, recentActivities) => {
    log('[On] Recent Activity Update');

    const historyWrapperNode = document.querySelector('.home-history--history-wrapper');
    const newNodes = [];

    for (const recentActivity of recentActivities) {
        // recentActivity = {
        //     timestamp: Date.now(),
        //     type: ActivityUpdatesType.Friends,
        //     current: newEntity,
        //     previous: oldEntity ?? null,
        // };

        const dateStr = new Date(recentActivity.timestamp).toLocaleTimeString();

        switch (recentActivity.type) {

            case ActivityUpdatesType.Friends: {

                // Get instance info from old and new. When there's no separate type
                // (e.g. "Offline", "Unknown"), render the name itself with the type-label
                // class so it matches the size/weight of "Public", "Friends Only", etc.
                // When both are present, the world name lives in its own span so it can
                // truncate with an ellipsis without clobbering the type label next to it.
                const formatStatus = ({ name, type }, typeClass) => {
                    if (!name) return `<span class="${typeClass}">${type}</span>`;
                    if (!type) return `<span class="${typeClass}">${apiTextHtml(name)}</span>`;
                    return `<span class="history-world-name">${apiTextHtml(name)}</span><span class="${typeClass}">${type}</span>`;
                };
                const previousInstanceInfo = formatStatus(getFriendStatus(recentActivity.previous), 'history-type-prev');
                const currentInstanceInfo = formatStatus(getFriendStatus(recentActivity.current), 'history-type');

                // Depending on whether it's a refresh or not the image might be already loaded
                const friendImgSrc = getCachedImage(recentActivity.current.imageHash);

                const imgOnlineClass = recentActivity.current.isOnline ? 'class="icon-is-online"' : '';

                let activityUpdateNode = createElement('div', {
                    className: 'friend-history-node',
                    innerHTML:
                        `<img ${imgOnlineClass} src="${escapeHtml(friendImgSrc)}" data-hash="${escapeHtml(recentActivity.current.imageHash)}"/>
                        <div class="friend-history-node--body">
                            <div class="friend-history-node--header">
                                <p class="friend-name-history">${apiTextHtml(recentActivity.current.name)}</p>
                                <span class="friend-history-node--timestamp">${dateStr}</span>
                            </div>
                            <p class="friend-status-history friend-status-history--prev">${previousInstanceInfo}</p>
                            <p class="friend-status-history friend-status-history--current"><span class="material-symbols-outlined friend-status-history--arrow">subdirectory_arrow_right</span>${currentInstanceInfo}</p>
                        </div>`,
                    onClick: () => ShowDetailsWrapper(DetailsType.User, recentActivity.current.id),
                });

                applyAutoFitFont(activityUpdateNode.querySelector('.friend-name-history'), { maxFontSize: 18, minFontSize: 11, measureSelf: true });
                newNodes.push(activityUpdateNode);
                break;
            }

            case ActivityUpdatesType.Invites: {
                // Get invite information
                const invite = recentActivity.invite;

                // Use cached image if available, otherwise use placeholder
                const userImgSrc = getCachedImage(invite.user.imageHash);

                let inviteHistoryNode = createElement('div', {
                    className: 'friend-history-node invite-history-node',
                    innerHTML:
                        `<img src="${escapeHtml(userImgSrc)}" data-hash="${escapeHtml(invite.user.imageHash)}"/>
                        <div class="friend-history-node--body">
                            <div class="friend-history-node--header">
                                <p class="friend-name-history">${apiTextHtml(invite.user.name)}</p>
                                <span class="friend-history-node--timestamp">${dateStr}</span>
                            </div>
                            <p class="friend-status-history">invited you to <strong>${apiTextHtml(invite.instanceName)}</strong></p>
                        </div>`,
                    onClick: () => ShowDetailsWrapper(DetailsType.User, invite.user.id),
                });

                applyAutoFitFont(inviteHistoryNode.querySelector('.friend-name-history'), { maxFontSize: 18, minFontSize: 11, measureSelf: true });
                newNodes.push(inviteHistoryNode);
                break;
            }

            case ActivityUpdatesType.InviteRequests: {
                // Get invite request information
                const inviteRequest = recentActivity.inviteRequest;

                // Use cached image if available, otherwise use placeholder
                const userImgSrc = getCachedImage(inviteRequest.sender.imageHash);

                let inviteRequestHistoryNode = createElement('div', {
                    className: 'friend-history-node invite-request-history-node',
                    innerHTML:
                        `<img src="${escapeHtml(userImgSrc)}" data-hash="${escapeHtml(inviteRequest.sender.imageHash)}"/>
                        <div class="friend-history-node--body">
                            <div class="friend-history-node--header">
                                <p class="friend-name-history">${apiTextHtml(inviteRequest.sender.name)}</p>
                                <span class="friend-history-node--timestamp">${dateStr}</span>
                            </div>
                            <p class="friend-status-history">requested an invite from you</p>
                        </div>`,
                    onClick: () => ShowDetailsWrapper(DetailsType.User, inviteRequest.sender.id),
                });

                applyAutoFitFont(inviteRequestHistoryNode.querySelector('.friend-name-history'), { maxFontSize: 18, minFontSize: 11, measureSelf: true });
                newNodes.push(inviteRequestHistoryNode);
                break;
            }
        }
    }

    historyWrapperNode.replaceChildren(...newNodes);
    
    // Apply current filter if any
    applyFriendActivityFilter();
});

// function getMemory() {
//     function toMb(bytes) {
//         return (bytes / (1000.0 * 1000)).toFixed(2);
//     }
//     const resourcesUsage = window.API.getResourceUsage();
//     for (const resourceValues of Object.values(resourcesUsage)) {
//         resourceValues.size = `${toMb(resourceValues.size)} MB`;
//         resourceValues.liveSize = `${toMb(resourceValues.liveSize)} MB`;
//     }
//     log(resourcesUsage);
//     return(resourcesUsage);
// }

document.querySelector('#login-use-access-key').addEventListener('click', _event => {
    const isAccessKey = document.querySelector('#login-use-access-key').checked;
    document.querySelector('#login-username').placeholder = isAccessKey ? 'CVR Username' : 'CVR Email';
    document.querySelector('#login-password').placeholder = isAccessKey ? 'CVR Access Key' : 'CVR Password';
});

document.querySelector('#login-username').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        document.querySelector('#login-password').focus({ focusVisible: true });
    }
});

document.querySelector('#login-password').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        document.querySelector('#login-authenticate').click();
    }
});

document.querySelector('#login-import-game-credentials').addEventListener('click', async _event => {
    try {
        await window.API.importGameCredentials();
        pushToast('Credential import successful!', 'confirm');
    }
    catch (e) {
        pushToast(e.message, 'error');
    }
});

document.querySelector('#login-authenticate').addEventListener('click', async _event => {
    if (document.querySelector('#login-username').value === '' || document.querySelector('#login-password').value === '') {
        pushToast('Missing credential information!', 'error');
        return;
    }
    const isAccessKey = document.querySelector('#login-use-access-key').checked;
    const saveCredentials = document.querySelector('#login-save-credentials').checked;
    const username = document.querySelector('#login-username').value;
    const credential = document.querySelector('#login-password').value;
    document.querySelector('.login-shade').style.display = 'none';
    document.querySelector('.loading-shade').style.display = 'flex';
    try {
        await window.API.authenticate(username, credential, isAccessKey, saveCredentials);
        pushToast(`Authenticated with the user ${username}`, 'confirm');
    }
    catch (e) {
        pushToast(e.message, 'error');
    }
    document.querySelector('.loading-shade').style.display = 'none';
});

document.querySelector('#logout-button').addEventListener('click', async _event => {
    document.querySelector('#login-username').value = '';
    document.querySelector('#login-password').value = '';
    window.API.logout();
});

document.querySelector('#check-updates-button').addEventListener('click', async _event => {
    _event.target.disabled = true;
    try {
        // If the update modal is already in the prompt layer — e.g. another
        // modal closed and hid the shade out from under it — just re-show it
        // rather than asking the backend, which would otherwise short-circuit
        // because `dialogOpened` is still set on its side.
        const existingUpdatePrompt = document.querySelector('.prompt-layer .update-prompt');
        if (existingUpdatePrompt) {
            openPrompt(existingUpdatePrompt);
        } else {
            const { hasUpdates, msg, updateInfo } = await window.API.checkForUpdates();
            if (hasUpdates && updateInfo) {
                promptUpdate(updateInfo);
            } else {
                pushToast(msg, 'confirm');
            }
        }
    } catch (error) {
        pushToast(error.message || 'Failed to check for updates', 'error');
    }
    _event.target.disabled = false;
});

document.querySelector('#clear-cached-images-button').addEventListener('click', async _event => {
    const button = _event.target;
    button.disabled = true;
    
    try {
        const result = await window.API.clearCachedImages();
        if (result.success) {
            pushToast(result.message, 'confirm');
            // Clear the in-memory cache as well
            clearImageCache();
        } else {
            pushToast(result.message, 'error');
        }
    } catch (error) {
        pushToast('Failed to clear cached images', 'error');
        log('Error clearing cached images:', error);
    }
    
    button.disabled = false;
});

document.querySelector('#open-logs-folder-button').addEventListener('click', async _event => {
    const button = _event.target;
    button.disabled = true;
    
    try {
        await window.API.openLogsFolder();
        pushToast('Logs folder opened', 'confirm');
    } catch (error) {
        pushToast('Failed to open logs folder', 'error');
        log('Error opening logs folder:', error);
    }
    
    button.disabled = false;
});

// Since it's a single page application, lets clear the cache occasionally.
setInterval(() => {
    window.API.clearCache();
    window.API.isDevToolsOpened().then(isOpened => {
        if (!isOpened) console.clear();
    });
}, 30 * 60 * 1000);

// Refresh active instances
document.querySelector('#instances-refresh').addEventListener('click', async _event => {
    const refreshButton = _event.target;
    if (refreshButton.classList.contains('refreshing')) {
        // The backend notification will handle showing the cooldown message
        return;
    }
    
    refreshButton.classList.add('refreshing');
    refreshButton.classList.remove('refresh-complete');
    
    try {
        const requestInitialized = await window.API.refreshInstances(true);
        if (requestInitialized) {
            // Show refreshing toast notification
            pushToast('Refreshing...', 'info');
            
            // Show completion state briefly
            refreshButton.classList.remove('refreshing');
            refreshButton.classList.add('refresh-complete');
            
            // Remove completion state after a short delay
            setTimeout(() => {
                refreshButton.classList.remove('refresh-complete');
            }, 1500);
        } else {
            // If request wasn't initialized (due to cooldown), the backend notification will show the message
            refreshButton.classList.remove('refreshing');
        }
    } catch (error) {
        refreshButton.classList.remove('refreshing');
        log('Refresh failed:', error);
    }
});

window.addEventListener('focus', async () => {
    const refreshButton = document.querySelector('#instances-refresh');
    if (refreshButton.classList.contains('refreshing')) return; // Prevent multiple refreshes
    
    refreshButton.classList.add('refreshing');
    refreshButton.classList.remove('refresh-complete');
    
    try {
        const requestInitialized = await window.API.refreshInstances(false);
        if (requestInitialized) {
            // Show completion state briefly for auto-refresh
            refreshButton.classList.remove('refreshing');
            refreshButton.classList.add('refresh-complete');
            
            // Remove completion state after a short delay
            setTimeout(() => {
                refreshButton.classList.remove('refresh-complete');
            }, 1000);
        } else {
            refreshButton.classList.remove('refreshing');
        }
    } catch (error) {
        refreshButton.classList.remove('refreshing');
        log('Auto-refresh failed:', error);
    }
});

window.API.getVersion();

window.API.receiveVersion((appVersion) => {
    document.querySelector('.navbar-version').innerHTML = `v${appVersion}`;
    // Also update the login version if it exists
    const loginVersion = document.querySelector('.login-version');
    if (loginVersion) {
        loginVersion.innerHTML = `v${appVersion}`;
    }
});

window.API.onSocketDied((_event) => promptReconnect());

// Handle backend notifications (including cooldown messages)
window.API.onNotification((_event, message, type) => {
    // Map backend ToastTypes to frontend toast types
    let toastType = 'info'; // default
    switch (type) {
        case 'confirm':
            toastType = 'confirm';
            break;
        case 'error':
            toastType = 'error';
            break;
        case 'info':
        default:
            toastType = 'info';
            break;
    }
    pushToast(message, toastType);
});

// Handle real-time mature content config updates
window.API.onMatureContentConfigUpdate((_event, matureConfig) => {
    log('Mature content config updated:', matureConfig);
    
    // Check if DOM elements exist
    if (!matureContentSetting || !matureContentCheckbox) {
        log('Mature content setting DOM elements not found during update');
        return;
    }
    
    // Update the setting visibility and state
    if (matureConfig.unlocked && !matureConfig.terminated) {
        log('Real-time update: showing mature content setting - unlocked:', matureConfig.unlocked, 'terminated:', matureConfig.terminated);
        matureContentSetting.style.display = 'flex';
        matureContentCheckbox.checked = matureConfig.enabled;
    } else {
        log('Real-time update: hiding mature content setting - unlocked:', matureConfig.unlocked, 'terminated:', matureConfig.terminated);
        matureContentSetting.style.display = 'none';
    }
});

// Settings page tab switching
document.querySelectorAll('.settings-tab').forEach(tab => {
    tab.addEventListener('click', () => {
        // Remove active class from all tabs and pages
        document.querySelectorAll('.settings-tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.settings-page').forEach(p => p.classList.remove('active'));

        // Add active class to clicked tab and corresponding page
        tab.classList.add('active');
        document.getElementById(`settings-${tab.dataset.tab}`).classList.add('active');
    });
});

// Handle "Close to System Tray" setting
const closeToTrayCheckbox = document.getElementById('setting-close-to-tray');

// Handle "Minimize to Tray Notification" setting
const minimizeToTrayNotificationCheckbox = document.getElementById('setting-minimize-to-tray-notification');

// Handle "Thumbnail Shape" setting
const thumbnailShapeDropdown = document.getElementById('setting-thumbnail-shape');

// Handle "Online Friends Thumbnail Shape" setting
const onlineFriendsThumbnailShapeDropdown = document.getElementById('setting-online-friends-thumbnail-shape');

// Handle "Recent Activity Max Count" setting
const recentActivityMaxCountDropdown = document.getElementById('setting-recent-activity-max-count');

// Handle "CVR Executable" setting
const cvrExecutableInput = document.getElementById('setting-cvr-executable');
const browseCvrExecutableButton = document.getElementById('browse-cvr-executable');

// Handle "Mature Content Visibility" setting
const matureContentCheckbox = document.getElementById('setting-mature-content-visibility');
const matureContentSetting = document.getElementById('mature-content-setting');

// Handle "Friend Notifications" setting
const friendNotificationsCheckbox = document.getElementById('setting-friend-notifications-enabled');

// Handle "Invite Notifications" settings
const inviteNotificationsCheckbox = document.getElementById('setting-invite-notifications-enabled');
const inviteRequestNotificationsCheckbox = document.getElementById('setting-invite-request-notifications-enabled');

// Handle "Notification Sounds" setting
const notificationSoundsCheckbox = document.getElementById('setting-notification-sounds-enabled');

// Handle "Suppress Post-Login Notifications" setting
const suppressPostLoginNotificationsCheckbox = document.getElementById('setting-suppress-post-login-notifications');

// Handle "XSOverlay Notifications" setting
const xsoverlayNotificationsCheckbox = document.getElementById('setting-xsoverlay-notifications-enabled');

// Handle "Notification Corner" setting
const notificationCornerDropdown = document.getElementById('setting-notification-corner');

// Function to apply thumbnail shape to all existing thumbnail containers
function applyThumbnailShape(shape) {
    const thumbnailContainers = document.querySelectorAll('.details-thumbnail-container');
    thumbnailContainers.forEach(container => {
        // Remove all shape classes
        container.classList.remove('shape-hexagonal', 'shape-square', 'shape-rounded', 'shape-circle');
        // Add the new shape class
        container.classList.add(`shape-${shape}`);
    });
}

// Function to apply thumbnail shape to all existing online friend images
function applyOnlineFriendsThumbnailShape(shape) {
    const onlineFriendImages = document.querySelectorAll('.online-friend-node--image');
    onlineFriendImages.forEach(image => {
        // Remove all shape classes
        image.classList.remove('shape-hexagonal', 'shape-square', 'shape-rounded', 'shape-circle');
        // Add the new shape class
        image.classList.add(`shape-${shape}`);
    });
}

// Function to update mature content setting visibility and state
async function updateMatureContentSetting() {
    // Check if DOM elements exist
    if (!matureContentSetting || !matureContentCheckbox) {
        log('Mature content setting DOM elements not found');
        return;
    }
    
    try {
        const matureConfig = await window.API.getMatureContentConfig();
        log('Mature content config received:', matureConfig);
        
        // Show the setting only if unlocked is true and terminated is false
        if (matureConfig.unlocked && !matureConfig.terminated) {
            log('Showing mature content setting - unlocked:', matureConfig.unlocked, 'terminated:', matureConfig.terminated);
            matureContentSetting.style.display = 'flex';
            matureContentCheckbox.checked = matureConfig.enabled;
        } else {
            log('Hiding mature content setting - unlocked:', matureConfig.unlocked, 'terminated:', matureConfig.terminated);
            matureContentSetting.style.display = 'none';
        }
    } catch (error) {
        log('Failed to get mature content config:', error);
        matureContentSetting.style.display = 'none';
    }
}

const verifyRelationships = document.getElementById('setting-verify-relationships');
verifyRelationships.addEventListener('change', async () => {
    try {
        await window.API.updateConfig({ VerifyRelationships: verifyRelationships.checked });
    } catch {
        verifyRelationships.checked = !verifyRelationships.checked;
        pushToast('Failed to save relationship settings', 'error');
    }
});

setInterval(() => {
    if (!verifyRelationships.checked || document.hidden || !currentActiveUser) return;
    const profile = document.querySelector('[data-profile-id]');
    const visible = new Set();
    const detailsOpen = document.querySelector('.details-shade').getClientRects().length;
    const selector = detailsOpen ? '[data-member-id]' : '[data-player-id], [data-friend-id]';
    for (const element of document.querySelectorAll(selector)) {
        const rect = element.getBoundingClientRect();
        if (!rect.width || !rect.height || rect.bottom <= 0 || rect.top >= innerHeight) continue;
        visible.add(element.dataset.memberId || element.dataset.playerId || element.dataset.friendId);
    }
    window.API.verifyRelationships(profile?.getClientRects().length ? profile.dataset.profileId : null, [...visible]);
}, 60000);

// Load initial settings from config
window.API.getConfig().then(config => {
    verifyRelationships.checked = !!config?.VerifyRelationships;
    if (config && config.CloseToSystemTray !== undefined) {
        closeToTrayCheckbox.checked = config.CloseToSystemTray;
    }
    if (config && config.ShowMinimizeToTrayNotification !== undefined) {
        minimizeToTrayNotificationCheckbox.checked = config.ShowMinimizeToTrayNotification;
    } else {
        // Default to enabled to preserve previous behavior
        minimizeToTrayNotificationCheckbox.checked = true;
    }
    if (config && config.ThumbnailShape !== undefined) {
        thumbnailShapeDropdown.value = config.ThumbnailShape;
        applyThumbnailShape(config.ThumbnailShape);
    }
    if (config && config.OnlineFriendsThumbnailShape !== undefined) {
        onlineFriendsThumbnailShapeDropdown.value = config.OnlineFriendsThumbnailShape;
        applyOnlineFriendsThumbnailShape(config.OnlineFriendsThumbnailShape);
    } else {
        // Default to 'rounded' if not set
        onlineFriendsThumbnailShapeDropdown.value = 'rounded';
        applyOnlineFriendsThumbnailShape('rounded');
    }
    if (config && config.RecentActivityMaxCount !== undefined) {
        recentActivityMaxCountDropdown.value = config.RecentActivityMaxCount.toString();
    } else {
        // Default to 25 if not set
        recentActivityMaxCountDropdown.value = '25';
    }
    if (config && config.CVRExecutable !== undefined) {
        cvrExecutableInput.value = config.CVRExecutable;
    }
    
    if (config && config.ShowFriendNotifications !== undefined) {
        friendNotificationsCheckbox.checked = config.ShowFriendNotifications;
    }
    
    if (config && config.ShowInviteNotifications !== undefined) {
        inviteNotificationsCheckbox.checked = config.ShowInviteNotifications;
    }
    
    if (config && config.ShowInviteRequestNotifications !== undefined) {
        inviteRequestNotificationsCheckbox.checked = config.ShowInviteRequestNotifications;
    }
    
    if (config && config.NotificationSoundsEnabled !== undefined) {
        notificationSoundsCheckbox.checked = config.NotificationSoundsEnabled;
    }
    
    if (config && config.SuppressPostLoginNotifications !== undefined) {
        suppressPostLoginNotificationsCheckbox.checked = config.SuppressPostLoginNotifications;
    }
    
    if (config && config.XSOverlayNotificationsEnabled !== undefined) {
        xsoverlayNotificationsCheckbox.checked = config.XSOverlayNotificationsEnabled;
    }
    
    if (config && config.CustomNotificationCorner !== undefined) {
        notificationCornerDropdown.value = config.CustomNotificationCorner;
    } else {
        // Default to 'bottom-right' if not set
        notificationCornerDropdown.value = 'bottom-right';
    }
    
    // Load mature content setting
    updateMatureContentSetting();
});

// Update config when "Close to System Tray" setting is changed
closeToTrayCheckbox.addEventListener('change', () => {
    window.API.updateConfig({ CloseToSystemTray: closeToTrayCheckbox.checked })
        .then(() => {
            pushToast('Setting saved', 'confirm');
        })
        .catch(err => {
            pushToast(`Error saving setting: ${err}`, 'error');
            // Revert checkbox state if save failed
            window.API.getConfig().then(config => {
                closeToTrayCheckbox.checked = config.CloseToSystemTray;
            });
        });
});

// Update config when "Minimize to Tray Notification" setting is changed
minimizeToTrayNotificationCheckbox.addEventListener('change', () => {
    window.API.updateConfig({ ShowMinimizeToTrayNotification: minimizeToTrayNotificationCheckbox.checked })
        .then(() => {
            pushToast('Setting saved', 'confirm');
        })
        .catch(err => {
            pushToast(`Error saving setting: ${err}`, 'error');
            window.API.getConfig().then(config => {
                minimizeToTrayNotificationCheckbox.checked = config.ShowMinimizeToTrayNotification !== false;
            });
        });
});

// Update config when "Thumbnail Shape" setting is changed
thumbnailShapeDropdown.addEventListener('change', () => {
    const selectedShape = thumbnailShapeDropdown.value;
    window.API.updateConfig({ ThumbnailShape: selectedShape })
        .then(() => {
            applyThumbnailShape(selectedShape);
            pushToast('Details view thumbnail shape updated', 'confirm');
        })
        .catch(err => {
            pushToast(`Error saving setting: ${err}`, 'error');
            // Revert dropdown state if save failed
            window.API.getConfig().then(config => {
                thumbnailShapeDropdown.value = config.ThumbnailShape;
            });
        });
});

// Update config when "Online Friends Thumbnail Shape" setting is changed
onlineFriendsThumbnailShapeDropdown.addEventListener('change', () => {
    const selectedShape = onlineFriendsThumbnailShapeDropdown.value;
    window.API.updateConfig({ OnlineFriendsThumbnailShape: selectedShape })
        .then(() => {
            applyOnlineFriendsThumbnailShape(selectedShape);
            pushToast('Online friends thumbnail shape updated', 'confirm');
        })
        .catch(err => {
            pushToast(`Error saving setting: ${err}`, 'error');
            // Revert dropdown state if save failed
            window.API.getConfig().then(config => {
                onlineFriendsThumbnailShapeDropdown.value = config.OnlineFriendsThumbnailShape || 'rounded';
            });
        });
});

// Update config when "Recent Activity Max Count" setting is changed
recentActivityMaxCountDropdown.addEventListener('change', () => {
    const selectedCount = parseInt(recentActivityMaxCountDropdown.value);
    window.API.updateConfig({ RecentActivityMaxCount: selectedCount })
        .then(() => {
            pushToast('Recent activity max count updated', 'confirm');
        })
        .catch(err => {
            pushToast(`Error saving setting: ${err}`, 'error');
            // Revert dropdown state if save failed
            window.API.getConfig().then(config => {
                recentActivityMaxCountDropdown.value = (config.RecentActivityMaxCount || 25).toString();
            });
        });
});

// Handle CVR Executable browse button
browseCvrExecutableButton.addEventListener('click', async () => {
    const button = browseCvrExecutableButton;
    button.disabled = true;
    
    try {
        const selectedPath = await window.API.selectCVRExecutable();
        cvrExecutableInput.value = selectedPath;
        pushToast('CVR executable path updated', 'confirm');
    } catch (error) {
        if (error.message !== 'User canceled CVR executable selection') {
            pushToast(`Error selecting CVR executable: ${error.message}`, 'error');
        }
    }
    
    button.disabled = false;
});

// Update mature content visibility when setting is changed
matureContentCheckbox.addEventListener('change', async () => {
    const checkbox = matureContentCheckbox;
    const originalState = checkbox.checked;
    
    try {
        checkbox.disabled = true;
        await window.API.setMatureContentVisibility(checkbox.checked);
        pushToast('Mature content visibility updated', 'confirm');
    } catch (error) {
        log('Failed to update mature content visibility:', error);
        pushToast(`Error updating mature content visibility: ${error.message}`, 'error');
        // Revert checkbox state if save failed
        checkbox.checked = !originalState;
    } finally {
        checkbox.disabled = false;
    }
});

// Update config when "Friend Notifications" setting is changed
friendNotificationsCheckbox.addEventListener('change', () => {
    window.API.updateConfig({ ShowFriendNotifications: friendNotificationsCheckbox.checked })
        .then(() => {
            const statusText = friendNotificationsCheckbox.checked ? 'enabled' : 'disabled';
            pushToast(`Friend online notifications ${statusText}`, 'confirm');
        })
        .catch(err => {
            pushToast(`Error saving setting: ${err}`, 'error');
            // Revert checkbox state if save failed
            window.API.getConfig().then(config => {
                friendNotificationsCheckbox.checked = config.ShowFriendNotifications || false;
            });
        });
});

// Update config when "Invite Notifications" setting is changed
inviteNotificationsCheckbox.addEventListener('change', () => {
    window.API.updateConfig({ ShowInviteNotifications: inviteNotificationsCheckbox.checked })
        .then(() => {
            const statusText = inviteNotificationsCheckbox.checked ? 'enabled' : 'disabled';
            pushToast(`Invite notifications ${statusText}`, 'confirm');
        })
        .catch(err => {
            pushToast(`Error saving setting: ${err}`, 'error');
            // Revert checkbox state if save failed
            window.API.getConfig().then(config => {
                inviteNotificationsCheckbox.checked = config.ShowInviteNotifications || false;
            });
        });
});

// Update config when "Invite Request Notifications" setting is changed
inviteRequestNotificationsCheckbox.addEventListener('change', () => {
    window.API.updateConfig({ ShowInviteRequestNotifications: inviteRequestNotificationsCheckbox.checked })
        .then(() => {
            const statusText = inviteRequestNotificationsCheckbox.checked ? 'enabled' : 'disabled';
            pushToast(`Invite request notifications ${statusText}`, 'confirm');
        })
        .catch(err => {
            pushToast(`Error saving setting: ${err}`, 'error');
            // Revert checkbox state if save failed
            window.API.getConfig().then(config => {
                inviteRequestNotificationsCheckbox.checked = config.ShowInviteRequestNotifications || false;
            });
        });
});

// Update config when "Notification Sounds" setting is changed
notificationSoundsCheckbox.addEventListener('change', () => {
    window.API.updateConfig({ NotificationSoundsEnabled: notificationSoundsCheckbox.checked })
        .then(() => {
            const statusText = notificationSoundsCheckbox.checked ? 'enabled' : 'disabled';
            pushToast(`Notification sounds ${statusText}`, 'confirm');
        })
        .catch(err => {
            pushToast(`Error saving setting: ${err}`, 'error');
            // Revert checkbox state if save failed
            window.API.getConfig().then(config => {
                notificationSoundsCheckbox.checked = config.NotificationSoundsEnabled !== false;
            });
        });
});

// Update config when "Suppress Post-Login Notifications" setting is changed
suppressPostLoginNotificationsCheckbox.addEventListener('change', () => {
    window.API.updateConfig({ SuppressPostLoginNotifications: suppressPostLoginNotificationsCheckbox.checked })
        .then(() => {
            const statusText = suppressPostLoginNotificationsCheckbox.checked ? 'enabled' : 'disabled';
            pushToast(`Post-login notification suppression ${statusText}`, 'confirm');
        })
        .catch(err => {
            pushToast(`Error saving setting: ${err}`, 'error');
            // Revert checkbox state if save failed
            window.API.getConfig().then(config => {
                suppressPostLoginNotificationsCheckbox.checked = config.SuppressPostLoginNotifications !== false;
            });
        });
});

// Update config when "XSOverlay Notifications" setting is changed
xsoverlayNotificationsCheckbox.addEventListener('change', () => {
    window.API.updateConfig({ XSOverlayNotificationsEnabled: xsoverlayNotificationsCheckbox.checked })
        .then(() => {
            const statusText = xsoverlayNotificationsCheckbox.checked ? 'enabled' : 'disabled';
            pushToast(`XSOverlay notifications ${statusText}`, 'confirm');
        })
        .catch(err => {
            pushToast(`Error saving setting: ${err}`, 'error');
            // Revert checkbox state if save failed
            window.API.getConfig().then(config => {
                xsoverlayNotificationsCheckbox.checked = config.XSOverlayNotificationsEnabled !== false;
            });
        });
});

// Update config when "Notification Corner" setting is changed
notificationCornerDropdown.addEventListener('change', () => {
    const selectedCorner = notificationCornerDropdown.value;
    const cornerNames = {
        'bottom-right': 'Bottom Right',
        'bottom-left': 'Bottom Left',
        'top-right': 'Top Right',
        'top-left': 'Top Left'
    };
    
    window.API.updateConfig({ CustomNotificationCorner: selectedCorner })
        .then(() => {
            pushToast(`Notification corner set to ${cornerNames[selectedCorner]}`, 'confirm');
        })
        .catch(err => {
            pushToast(`Error saving setting: ${err}`, 'error');
            // Revert dropdown state if save failed
            window.API.getConfig().then(config => {
                notificationCornerDropdown.value = config.CustomNotificationCorner || 'bottom-right';
            });
        });
});

// Set up refresh button event listeners (only once to prevent stacking)
document.querySelector('#worlds-refresh')?.addEventListener('click', () => {
    // Show loading state for manual refresh
    const loadingElement = document.querySelector('.worlds-loading');
    const wrapperElement = document.querySelector('.worlds-wrapper');
    if (loadingElement) {
        loadingElement.classList.remove('hidden');
    }
    if (wrapperElement) {
        wrapperElement.style.display = 'none';
    }
    window.API.refreshGetActiveUserWorlds();
});

document.querySelector('#avatars-refresh')?.addEventListener('click', () => {
    // Show loading state for manual refresh
    const loadingElement = document.querySelector('.avatars-loading');
    const wrapperElement = document.querySelector('.avatars-wrapper');
    if (loadingElement) {
        loadingElement.classList.remove('hidden');
    }
    if (wrapperElement) {
        wrapperElement.style.display = 'none';
    }
    window.API.refreshGetActiveUserAvatars();
});

document.querySelector('#props-refresh')?.addEventListener('click', () => {
    // Show loading state for manual refresh
    const loadingElement = document.querySelector('.props-loading');
    const wrapperElement = document.querySelector('.props-wrapper');
    if (loadingElement) {
        loadingElement.classList.remove('hidden');
    }
    if (wrapperElement) {
        wrapperElement.style.display = 'none';
    }
    window.API.refreshGetActiveUserProps();
});

const layoutChoices = [
    ['small', 'apps', 'Small cards'],
    ['medium', 'grid_view', 'Medium cards'],
    ['large', 'crop_square', 'Large cards'],
    ['single', 'view_list', 'Single list'],
    ['double', 'view_column_2', 'Double list'],
];
const sortChoices = [
    ['Name', 'sort_by_alpha', 'Name'],
    ['LastUpdated', 'update', 'Last Updated'],
    ['Age', 'calendar_month', 'Upload Date'],
];

// Chromium copies the chosen option into selectedcontent, including on
// programmatic changes. The select handles focus, dismissal and keyboard input.
function createContentMenu(className, label, choices) {
    const menu = createElement('select', {
        className: `content-menu ${className}`,
        tooltip: label,
        innerHTML: `
            <button type="button"><selectedcontent></selectedcontent></button>
            ${choices.map(([value, icon, text]) => `
                <option value="${value}">
                    <span class="material-symbols-outlined" data-icon="${icon}" aria-hidden="true"></span>
                    <span class="content-menu-label">${text}</span>
                </option>`).join('')}`,
    });
    menu.setAttribute('aria-label', label);
    return menu;
}

// Keep the controls in sync without changing the fixed lists in detail tabs.
const contentPages = ['friends', 'avatars', 'worlds', 'props', 'groups', 'search'];
const contentViews = [];

function applyContentView(layout) {
    for (const { view, grids } of contentViews) {
        view.value = layout;
        for (const grid of grids) grid.dataset.view = layout;
    }
}

for (const type of contentPages) {
    const page = document.getElementById(`display-${type}`);
    const grids = page.querySelectorAll(type === 'search' ? '.search-results-grid' : `.${type}-wrapper`);
    const search = page.querySelector('.content-search');
    const toolbar = document.createElement('div');
    toolbar.className = 'content-view-controls';
    const view = createContentMenu('content-view', 'View layout', layoutChoices);
    search.replaceWith(toolbar);
    toolbar.append(search, view);

    contentViews.push({ view, grids });
    view.addEventListener('change', () => {
        applyContentView(view.value);
        localStorage.setItem('contentView', view.value);
    });
}

// Migrate the first valid per-page preference in My Contents order, then Search.
const viewOptions = layoutChoices.map(([value]) => value);
let savedView = localStorage.getItem('contentView');
if (!viewOptions.includes(savedView)) {
    savedView = contentPages.map(type => localStorage.getItem(`contentView.${type}`))
        .find(layout => viewOptions.includes(layout)) ?? 'medium';
    localStorage.setItem('contentView', savedView);
}
applyContentView(savedView);

document.querySelectorAll('.content-sort').forEach(async (container) => {
    const contentType = container.dataset.content;
    const orderDropdown = createContentMenu('content-sort-order', 'Sort by', sortChoices);
    container.prepend(orderDropdown);
    const directionButton = container.querySelector('.content-sort-direction');
    orderDropdown.disabled = directionButton.disabled = true;
    let sort;

    const showSort = (newSort) => {
        sort = newSort;
        orderDropdown.value = sort.order;
        directionButton.textContent = sort.ascending ? 'arrow_upward' : 'arrow_downward';
        directionButton.dataset.tooltip = sort.ascending ? 'Ascending' : 'Descending';
    };

    const changeSort = async (newSort) => {
        const previousSort = sort;
        showSort(newSort);
        try {
            await window.API.updateConfig({ ContentSort: { [contentType]: newSort } });
            document.querySelector(`#${contentType}-refresh`).click();
        }
        catch (error) {
            showSort(previousSort);
            pushToast(`Error saving setting: ${error}`, 'error');
        }
    };

    orderDropdown.addEventListener('change', () => changeSort({ ...sort, order: orderDropdown.value }));
    directionButton.addEventListener('click', () => changeSort({ ...sort, ascending: !sort.ascending }));

    showSort((await window.API.getConfig()).ContentSort[contentType]);
    orderDropdown.disabled = directionButton.disabled = false;
});

applyTooltips();

// Props and World functions moved to user_content.js module

// Function to handle new content discovery
async function handleNewContentDiscovery() {
    const searchBar = document.getElementById('search-bar');
    const newButton = document.getElementById('discover-new');
    
    // Show loading state
    document.querySelector('.search-status').classList.add('hidden');
    document.querySelector('.search-no-results').classList.add('hidden');
    document.querySelector('.search-loading').classList.remove('hidden');
    hideAllSearchCategories();

    // Disable the button and search bar while fetching
    newButton.disabled = true;
    searchBar.disabled = true;

    try {
        // Get search output containers
        const searchOutputUsers = document.querySelector('.search-output--users');
        const searchOutputWorlds = document.querySelector('.search-output--worlds');
        const searchOutputAvatars = document.querySelector('.search-output--avatars');
        const searchOutputProps = document.querySelector('.search-output--props');

        const userResults = []; // No new users available
        const worldsResults = [];
        const avatarResults = [];
        const propsResults = [];

        // We need to fetch from the system categories directly
        // since these are not included in the user's regular collections
        const [avatars, props, newWorlds] = await Promise.all([
            window.API.getAvatarsByCategory('new'),
            window.API.getPropsByCategory('new'),
            window.API.getWorldsByCategory('wrldnew', 0, 'Default', 'Ascending').catch(error => {
                log('Error fetching new worlds:', error);
                pushToast('Error fetching new worlds', 'error');
                return [];
            }),
        ]);

        // Process new avatars
        for (const avatar of avatars) {
            const creatorInfo = avatar.author ?
                `<p class="creator-info"><span class="material-symbols-outlined">person</span>By: ${apiTextHtml(avatar.author.name)}</p>` : '';

            const additionalInfo = `
                ${creatorInfo}
                <div class="search-result-detail">
                    <span class="material-symbols-outlined">person_outline</span>Avatar
                </div>`;

            let searchResult = createElement('div', {
                className: 'search-output--node',
                innerHTML: `
                    <div class="thumbnail-container">
                        <img src="img/ui/placeholder.png" data-hash="${escapeHtml(avatar.imageHash)}" class="hidden"/>
                    </div>
                    <div class="search-result-content">
                        <p class="search-result-name">${apiTextHtml(avatar.name)}</p>
                        <p class="search-result-type">avatar</p>
                        ${additionalInfo}
                    </div>
                `,
                onClick: () => ShowDetailsWrapper(DetailsType.Avatar, avatar.id),
            });

            // Set background image - use cached image if available, otherwise placeholder
            const thumbnailContainer = searchResult.querySelector('.thumbnail-container');
            const cachedImage = getCachedImage(avatar.imageHash);
            thumbnailContainer.style.backgroundImage = `url('${cachedImage}')`;
            thumbnailContainer.style.backgroundSize = 'cover';
            thumbnailContainer.dataset.hash = avatar.imageHash;

            avatarResults.push(searchResult);
        }

        log(`Fetched ${newWorlds.length} new worlds from wrldnew category`);

        // Process new worlds
        for (const world of newWorlds) {
            // Handle tags if available
            let tagsList = '';
            if (world.tags && world.tags.length > 0) {
                const tagElements = world.tags.slice(0, 3).map(tag =>
                    `<span class="world-tag">${apiTextHtml(tag)}</span>`
                ).join('');
                tagsList = `<div class="world-tags">${tagElements}</div>`;
            }

            const creatorInfo = world.author ?
                `<p class="creator-info"><span class="material-symbols-outlined">person</span>By: ${apiTextHtml(world.author.name)}</p>` : '';

            const additionalInfo = `
                ${creatorInfo}
                ${tagsList}
                <div class="search-result-detail">
                    <span class="material-symbols-outlined">travel_explore</span>Explore
                </div>`;

            let searchResult = createElement('div', {
                className: 'search-output--node',
                innerHTML: `
                    <div class="thumbnail-container">
                        <img src="img/ui/placeholder.png" data-hash="${escapeHtml(world.imageHash)}" class="hidden"/>
                    </div>
                    <div class="search-result-content">
                        <p class="search-result-name">${apiTextHtml(world.name)}</p>
                        <p class="search-result-type">world</p>
                        ${additionalInfo}
                    </div>
                `,
                onClick: () => ShowDetailsWrapper(DetailsType.World, world.id),
            });

            // Set background image - use cached image if available, otherwise placeholder
            const thumbnailContainer = searchResult.querySelector('.thumbnail-container');
            const cachedImage = getCachedImage(world.imageHash);
            thumbnailContainer.style.backgroundImage = `url('${cachedImage}')`;
            thumbnailContainer.style.backgroundSize = 'cover';
            thumbnailContainer.dataset.hash = world.imageHash;

            worldsResults.push(searchResult);
        }

        // Process new props
        for (const prop of props) {
            const creatorInfo = prop.author ?
                `<p class="creator-info"><span class="material-symbols-outlined">person</span>By: ${apiTextHtml(prop.author.name)}</p>` : '';

            const additionalInfo = `
                ${creatorInfo}
                <div class="search-result-detail">
                    <span class="material-symbols-outlined">category</span>Prop
                </div>`;

            let searchResult = createElement('div', {
                className: 'search-output--node',
                innerHTML: `
                    <div class="thumbnail-container">
                        <img src="img/ui/placeholder.png" data-hash="${escapeHtml(prop.imageHash)}" class="hidden"/>
                    </div>
                    <div class="search-result-content">
                        <p class="search-result-name">${apiTextHtml(prop.name)}</p>
                        <p class="search-result-type">prop</p>
                        ${additionalInfo}
                    </div>
                `,
                onClick: () => ShowDetailsWrapper(DetailsType.Prop, prop.id),
            });

            // Set background image - use cached image if available, otherwise placeholder
            const thumbnailContainer = searchResult.querySelector('.thumbnail-container');
            const cachedImage = getCachedImage(prop.imageHash);
            thumbnailContainer.style.backgroundImage = `url('${cachedImage}')`;
            thumbnailContainer.style.backgroundSize = 'cover';
            thumbnailContainer.dataset.hash = prop.imageHash;

            propsResults.push(searchResult);
        }

        log(`New content discovery results: Avatars: ${avatarResults.length}, Worlds: ${worldsResults.length}, Props: ${propsResults.length}`);

        // Replace previous search results with the new content results
        searchOutputUsers.replaceChildren(...userResults);
        searchOutputWorlds.replaceChildren(...worldsResults);
        searchOutputAvatars.replaceChildren(...avatarResults);
        searchOutputProps.replaceChildren(...propsResults);

        // Show/hide categories based on results and uncollapse them
        toggleCategoryVisibility('.users-category', userResults.length > 0);
        toggleCategoryVisibility('.worlds-category', worldsResults.length > 0);
        toggleCategoryVisibility('.avatars-category', avatarResults.length > 0);
        toggleCategoryVisibility('.props-category', propsResults.length > 0);

        // Uncollapse all visible categories after fetching new content
        document.querySelectorAll('.search-output-category:not(.empty)').forEach(category => {
            category.classList.remove('collapsed');
        });

        // Add category counts to headers
        updateCategoryCount('.users-category', userResults.length);
        updateCategoryCount('.worlds-category', worldsResults.length);
        updateCategoryCount('.avatars-category', avatarResults.length);
        updateCategoryCount('.props-category', propsResults.length);

        // Clear the search bar to indicate this is discover content, not search results
        searchBar.value = '';

        // Show "no results" message if no results found
        const totalResults = userResults.length + worldsResults.length + avatarResults.length + propsResults.length;
        if (totalResults === 0) {
            document.querySelector('.search-no-results').classList.remove('hidden');
        } else {
            document.querySelector('.search-no-results').classList.add('hidden');
        }

        pushToast(`New content loaded! Found ${totalResults} items.`, 'confirm');
    } catch (error) {
        pushToast('Error fetching new content', 'error');
        log('Error fetching new content:', error);
    } finally {
        // Hide loading state and re-enable controls regardless of success/failure
        document.querySelector('.search-loading').classList.add('hidden');
        newButton.disabled = false;
        searchBar.disabled = false;
        applyTooltips();
    }
}

// Function to handle recently updated content discovery
async function handleRecentlyUpdatedDiscovery() {
    const searchBar = document.getElementById('search-bar');
    const updatedButton = document.getElementById('discover-updated');
    
    // Show loading state
    document.querySelector('.search-status').classList.add('hidden');
    document.querySelector('.search-no-results').classList.add('hidden');
    document.querySelector('.search-loading').classList.remove('hidden');
    hideAllSearchCategories();

    // Disable the button and search bar while fetching
    updatedButton.disabled = true;
    searchBar.disabled = true;

    try {
        // Get search output containers
        const searchOutputUsers = document.querySelector('.search-output--users');
        const searchOutputWorlds = document.querySelector('.search-output--worlds');
        const searchOutputAvatars = document.querySelector('.search-output--avatars');
        const searchOutputProps = document.querySelector('.search-output--props');

        const userResults = []; // No recently updated users available
        const worldsResults = [];
        const avatarResults = [];
        const propsResults = [];

        // We need to fetch from the system categories directly
        // since these are not included in the user's regular collections
        const [avatars, props, recentlyUpdatedWorlds] = await Promise.all([
            window.API.getAvatarsByCategory('recentlyUpdated'),
            window.API.getPropsByCategory('recentlyUpdated'),
            window.API.getWorldsByCategory('wrldrecentlyupdated', 0, 'Default', 'Ascending').catch(error => {
                log('Error fetching recently updated worlds:', error);
                pushToast('Error fetching recently updated worlds', 'error');
                return [];
            }),
        ]);

        // Process recently updated avatars
        for (const avatar of avatars) {
            const creatorInfo = avatar.author ?
                `<p class="creator-info"><span class="material-symbols-outlined">person</span>By: ${apiTextHtml(avatar.author.name)}</p>` : '';

            const additionalInfo = `
                ${creatorInfo}
                <div class="search-result-detail">
                    <span class="material-symbols-outlined">person_outline</span>Avatar
                </div>`;

            let searchResult = createElement('div', {
                className: 'search-output--node',
                innerHTML: `
                    <div class="thumbnail-container">
                        <img src="img/ui/placeholder.png" data-hash="${escapeHtml(avatar.imageHash)}" class="hidden"/>
                    </div>
                    <div class="search-result-content">
                        <p class="search-result-name">${apiTextHtml(avatar.name)}</p>
                        <p class="search-result-type">avatar</p>
                        ${additionalInfo}
                    </div>
                `,
                onClick: () => ShowDetailsWrapper(DetailsType.Avatar, avatar.id),
            });

            // Set background image - use cached image if available, otherwise placeholder
            const thumbnailContainer = searchResult.querySelector('.thumbnail-container');
            const cachedImage = getCachedImage(avatar.imageHash);
            thumbnailContainer.style.backgroundImage = `url('${cachedImage}')`;
            thumbnailContainer.style.backgroundSize = 'cover';
            thumbnailContainer.dataset.hash = avatar.imageHash;

            avatarResults.push(searchResult);
        }

        log(`Fetched ${recentlyUpdatedWorlds.length} recently updated worlds from wrldrecentlyupdated category`);

        // Process recently updated worlds
        for (const world of recentlyUpdatedWorlds) {
            // Handle tags if available
            let tagsList = '';
            if (world.tags && world.tags.length > 0) {
                const tagElements = world.tags.slice(0, 3).map(tag =>
                    `<span class="world-tag">${apiTextHtml(tag)}</span>`
                ).join('');
                tagsList = `<div class="world-tags">${tagElements}</div>`;
            }

            const creatorInfo = world.author ?
                `<p class="creator-info"><span class="material-symbols-outlined">person</span>By: ${apiTextHtml(world.author.name)}</p>` : '';

            const additionalInfo = `
                ${creatorInfo}
                ${tagsList}
                <div class="search-result-detail">
                    <span class="material-symbols-outlined">travel_explore</span>Explore
                </div>`;

            let searchResult = createElement('div', {
                className: 'search-output--node',
                innerHTML: `
                    <div class="thumbnail-container">
                        <img src="img/ui/placeholder.png" data-hash="${escapeHtml(world.imageHash)}" class="hidden"/>
                    </div>
                    <div class="search-result-content">
                        <p class="search-result-name">${apiTextHtml(world.name)}</p>
                        <p class="search-result-type">world</p>
                        ${additionalInfo}
                    </div>
                `,
                onClick: () => ShowDetailsWrapper(DetailsType.World, world.id),
            });

            // Set background image - use cached image if available, otherwise placeholder
            const thumbnailContainer = searchResult.querySelector('.thumbnail-container');
            const cachedImage = getCachedImage(world.imageHash);
            thumbnailContainer.style.backgroundImage = `url('${cachedImage}')`;
            thumbnailContainer.style.backgroundSize = 'cover';
            thumbnailContainer.dataset.hash = world.imageHash;

            worldsResults.push(searchResult);
        }

        // Process recently updated props
        for (const prop of props) {
            const creatorInfo = prop.author ?
                `<p class="creator-info"><span class="material-symbols-outlined">person</span>By: ${apiTextHtml(prop.author.name)}</p>` : '';

            const additionalInfo = `
                ${creatorInfo}
                <div class="search-result-detail">
                    <span class="material-symbols-outlined">category</span>Prop
                </div>`;

            let searchResult = createElement('div', {
                className: 'search-output--node',
                innerHTML: `
                    <div class="thumbnail-container">
                        <img src="img/ui/placeholder.png" data-hash="${escapeHtml(prop.imageHash)}" class="hidden"/>
                    </div>
                    <div class="search-result-content">
                        <p class="search-result-name">${apiTextHtml(prop.name)}</p>
                        <p class="search-result-type">prop</p>
                        ${additionalInfo}
                    </div>
                `,
                onClick: () => ShowDetailsWrapper(DetailsType.Prop, prop.id),
            });

            // Set background image - use cached image if available, otherwise placeholder
            const thumbnailContainer = searchResult.querySelector('.thumbnail-container');
            const cachedImage = getCachedImage(prop.imageHash);
            thumbnailContainer.style.backgroundImage = `url('${cachedImage}')`;
            thumbnailContainer.style.backgroundSize = 'cover';
            thumbnailContainer.dataset.hash = prop.imageHash;

            propsResults.push(searchResult);
        }

        log(`Recently updated discovery results: Avatars: ${avatarResults.length}, Worlds: ${worldsResults.length}, Props: ${propsResults.length}`);

        // Replace previous search results with the recently updated content results
        searchOutputUsers.replaceChildren(...userResults);
        searchOutputWorlds.replaceChildren(...worldsResults);
        searchOutputAvatars.replaceChildren(...avatarResults);
        searchOutputProps.replaceChildren(...propsResults);

        // Show/hide categories based on results and uncollapse them
        toggleCategoryVisibility('.users-category', userResults.length > 0);
        toggleCategoryVisibility('.worlds-category', worldsResults.length > 0);
        toggleCategoryVisibility('.avatars-category', avatarResults.length > 0);
        toggleCategoryVisibility('.props-category', propsResults.length > 0);

        // Uncollapse all visible categories after fetching recently updated content
        document.querySelectorAll('.search-output-category:not(.empty)').forEach(category => {
            category.classList.remove('collapsed');
        });

        // Add category counts to headers
        updateCategoryCount('.users-category', userResults.length);
        updateCategoryCount('.worlds-category', worldsResults.length);
        updateCategoryCount('.avatars-category', avatarResults.length);
        updateCategoryCount('.props-category', propsResults.length);

        // Clear the search bar to indicate this is discover content, not search results
        searchBar.value = '';

        // Show "no results" message if no results found
        const totalResults = userResults.length + worldsResults.length + avatarResults.length + propsResults.length;
        if (totalResults === 0) {
            document.querySelector('.search-no-results').classList.remove('hidden');
        } else {
            document.querySelector('.search-no-results').classList.add('hidden');
        }

        pushToast(`Recently updated content loaded! Found ${totalResults} items.`, 'confirm');
    } catch (error) {
        pushToast('Error fetching recently updated content', 'error');
        log('Error fetching recently updated content:', error);
    } finally {
        // Hide loading state and re-enable controls regardless of success/failure
        document.querySelector('.search-loading').classList.add('hidden');
        updatedButton.disabled = false;
        searchBar.disabled = false;
        applyTooltips();
    }
}

// Handle "Manage Friend Notifications" button
const manageFriendNotificationsButton = document.getElementById('manage-friend-notifications-button');

manageFriendNotificationsButton.addEventListener('click', async () => {
    try {
        // Get list of friends with notifications enabled
        const friendsWithNotifications = await window.API.getFriendsWithNotifications();
        
        // Show the manage friend notifications modal
        showManageFriendNotificationsModal(friendsWithNotifications);
    } catch (error) {
        console.error('Failed to get friends with notifications:', error);
        pushToast('Failed to load friend notifications list', 'error');
    }
});

// Function to show the manage friend notifications modal
function showManageFriendNotificationsModal(friendsWithNotifications) {
    const modal = createElement('div', { className: 'prompt manage-notifications-modal' });
    
    // Modal title
    const modalTitle = createElement('div', { 
        className: 'prompt-title', 
        textContent: 'Manage Friend Notifications' 
    });
    
    // Modal content
    const modalContent = createElement('div', { className: 'prompt-text' });
    
    // Instructions
    const instructions = createElement('p', {
        textContent: `Friends with notifications enabled (${friendsWithNotifications.length}):`,
        className: 'manage-notifications-instructions'
    });
    modalContent.appendChild(instructions);
    
    // Friends container
    const friendsContainer = createElement('div', { className: 'manage-notifications-friends-container' });
    
    if (friendsWithNotifications.length === 0) {
        const noFriendsMessage = createElement('div', {
            className: 'manage-notifications-no-friends',
            textContent: 'No friends have notifications enabled. You can enable notifications for individual friends by viewing their profile.'
        });
        friendsContainer.appendChild(noFriendsMessage);
    } else {
        // Create list items for each friend
        friendsWithNotifications.forEach(friend => {
            const friendItem = createElement('div', { className: 'manage-notifications-friend-item' });
            
            // Friend avatar
            const friendAvatar = createElement('img', {
                className: 'manage-notifications-friend-avatar',
                src: 'img/ui/placeholder.png'
            });
            // Use the proper image loading system
            setImageSource(friendAvatar, friend.imageHash);
            
            // Friend info
            const friendInfo = createElement('div', { className: 'manage-notifications-friend-info' });
            
            const friendName = createElement('div', {
                className: 'manage-notifications-friend-name',
                textContent: decodeHtmlEntities(friend.name)
            });
            
            const friendStatus = createElement('div', {
                className: `manage-notifications-friend-status ${friend.isOnline ? 'online' : 'offline'}`,
                textContent: friend.isOnline ? 'Online' : 'Offline'
            });
            
            friendInfo.appendChild(friendName);
            friendInfo.appendChild(friendStatus);
            
            // Remove button
            const removeButton = createElement('button', {
                className: 'manage-notifications-remove-button',
                innerHTML: '<span class="material-symbols-outlined">notifications_off</span>',
                title: 'Disable notifications for this friend',
                onClick: async () => {
                    try {
                        await window.API.setFriendNotification(friend.id, false);
                        pushToast(`Disabled notifications for ${friend.name}`, 'confirm');
                        
                        // Remove the friend item from the list
                        friendItem.remove();
                        
                        // Update the counter
                        const remainingCount = friendsContainer.querySelectorAll('.manage-notifications-friend-item').length;
                        instructions.textContent = `Friends with notifications enabled (${remainingCount}):`;
                        
                        // Show "no friends" message if list is now empty
                        if (remainingCount === 0) {
                            const noFriendsMessage = createElement('div', {
                                className: 'manage-notifications-no-friends',
                                textContent: 'No friends have notifications enabled. You can enable notifications for individual friends by viewing their profile.'
                            });
                            friendsContainer.appendChild(noFriendsMessage);
                        }
                    } catch (error) {
                        console.error('Failed to disable friend notification:', error);
                        pushToast('Failed to disable notification', 'error');
                    }
                }
            });
            
            // View profile button
            const viewProfileButton = createElement('button', {
                className: 'manage-notifications-view-profile-button',
                innerHTML: '<span class="material-symbols-outlined">person</span>',
                title: 'View friend profile',
                onClick: () => {
                    // Close the modal first
                    closePrompt(modal);

                    // Open the friend's profile
                    ShowDetailsWrapper(DetailsType.User, friend.id);
                }
            });
            
            // Actions container
            const actionsContainer = createElement('div', { className: 'manage-notifications-friend-actions' });
            actionsContainer.appendChild(viewProfileButton);
            actionsContainer.appendChild(removeButton);
            
            // Assemble friend item
            friendItem.appendChild(friendAvatar);
            friendItem.appendChild(friendInfo);
            friendItem.appendChild(actionsContainer);
            
            friendsContainer.appendChild(friendItem);
        });
    }
    
    modalContent.appendChild(friendsContainer);
    
    // Modal buttons
    const modalButtons = createElement('div', { className: 'prompt-buttons' });
    
    // Close button
    const closeButton = createElement('button', {
        className: 'prompt-btn-neutral',
        textContent: 'Close',
        onClick: () => closePrompt(modal),
    });

    modalButtons.appendChild(closeButton);

    // Assemble modal
    modal.append(modalTitle, modalContent, modalButtons);
    openPrompt(modal);

    // Apply tooltips to newly created elements
    applyTooltips();
}

// ======= SETTINGS ELEMENTS =======
const notificationVolumeSlider = document.getElementById('setting-notification-volume');
const notificationVolumeValue = document.getElementById('notification-volume-value');
const notificationStyleAdvanced = document.getElementById('notification-style-advanced');
const notificationStyleLegacy = document.getElementById('notification-style-legacy');
// ... existing code ...
window.API.getConfig().then(config => {
    // ... existing code ...
    if (config && config.NotificationVolume !== undefined) {
        const volume = Math.round(config.NotificationVolume * 100);
        notificationVolumeSlider.value = volume;
        notificationVolumeValue.textContent = `${volume}%`;
    } else {
        notificationVolumeSlider.value = 100;
        notificationVolumeValue.textContent = '100%';
    }
    if (config && config.UseCustomNotifications !== undefined) {
        if (config.UseCustomNotifications) {
            notificationStyleAdvanced.checked = true;
        } else {
            notificationStyleLegacy.checked = true;
        }
    } else {
        notificationStyleAdvanced.checked = true;
    }
});
// ... existing code ...
notificationVolumeSlider.addEventListener('input', () => {
    const volume = parseInt(notificationVolumeSlider.value, 10);
    notificationVolumeValue.textContent = `${volume}%`;
});
notificationVolumeSlider.addEventListener('change', () => {
    const volume = Math.max(0, Math.min(100, parseInt(notificationVolumeSlider.value, 10)));
    window.API.updateConfig({ NotificationVolume: volume / 100 })
        .then(() => {
            pushToast('Notification volume updated', 'confirm');
        })
        .catch(err => {
            pushToast(`Error saving setting: ${err}`, 'error');
            window.API.getConfig().then(config => {
                const fallback = config.NotificationVolume !== undefined ? Math.round(config.NotificationVolume * 100) : 100;
                notificationVolumeSlider.value = fallback;
                notificationVolumeValue.textContent = `${fallback}%`;
            });
        });
});
notificationStyleAdvanced.addEventListener('change', () => {
    if (notificationStyleAdvanced.checked) {
        window.API.updateConfig({ UseCustomNotifications: true })
            .then(() => {
                pushToast('Advanced notifications enabled', 'confirm');
            })
            .catch(err => {
                pushToast(`Error saving setting: ${err}`, 'error');
                window.API.getConfig().then(config => {
                    if (config.UseCustomNotifications) {
                        notificationStyleAdvanced.checked = true;
                    } else {
                        notificationStyleLegacy.checked = true;
                    }
                });
            });
    }
});
notificationStyleLegacy.addEventListener('change', () => {
    if (notificationStyleLegacy.checked) {
        window.API.updateConfig({ UseCustomNotifications: false })
            .then(() => {
                pushToast('Legacy notifications enabled', 'confirm');
            })
            .catch(err => {
                pushToast(`Error saving setting: ${err}`, 'error');
                window.API.getConfig().then(config => {
                    if (config.UseCustomNotifications) {
                        notificationStyleAdvanced.checked = true;
                    } else {
                        notificationStyleLegacy.checked = true;
                    }
                });
            });
    }
});
// ... existing code ...
