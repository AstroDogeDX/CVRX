import { apiTextHtml, decodeHtmlEntities, escapeHtml } from './html.js';
// ===================
// USER CONTENT MODULE
// ===================

import { pushToast } from './toasty_notifications.js';
import { applyTooltips } from './tooltip.js';
import { createElement } from '../frontend.js';
import { showFavouritesModal } from './favourites_modal.js';
import { applyAutoFitFont } from './details_constructor.js';

// Material Symbol that best represents each instance privacy / status label.
// Falls back to a generic help icon for anything not in the table.
function getInstanceTypeIcon(typeLabel) {
    switch (typeLabel) {
        case 'Public': return 'public';
        case 'Friends of Friends': return 'groups';
        case 'Friends Only': return 'group';
        case 'Group': return 'diversity_3';
        case 'Friends of Group': return 'workspaces';
        case 'Group Public': return 'language';
        case 'Everyone Can Invite': return 'forward_to_inbox';
        case 'Owner Must Invite': return 'lock_person';
        case 'Offline Instance': return 'wifi_off';
        case 'Private Instance': return 'lock';
        default: return 'help_outline';
    }
}

// Import shared log function or create local one
let isPackaged = false;
window.API.isPackaged().then(packaged => {
    isPackaged = packaged;
});

const log = (msg) => {
    if (!isPackaged) console.log(msg);
};

// ===============
// FRIENDS SECTION
// ===============

// Set of image hashes that the main process has confirmed are on disk and
// therefore servable via the cvr-image:// protocol. Previously this map held
// the full base64 string per image; that pinned hundreds of MB in the JS heap.
export const readyImageHashes = new Set();

export function markImageReady(imageHash) {
    if (imageHash) readyImageHashes.add(imageHash);
}

export function clearImageCache() {
    readyImageHashes.clear();
}

// Helper function to get cached image URL or placeholder
export function getCachedImage(imageHash) {
    if (imageHash && readyImageHashes.has(imageHash)) {
        return `cvr-image://${imageHash}`;
    }
    return 'img/ui/placeholder.png';
}

// Helper function to set image source with cache check
export function setImageSource(element, imageHash, isBackgroundImage = false) {
    const imageSrc = getCachedImage(imageHash);

    if (isBackgroundImage) {
        element.style.backgroundImage = `url('${imageSrc}')`;
        element.style.backgroundSize = 'cover';
    } else {
        element.src = imageSrc;
    }

    // Always set the hash for future updates
    element.dataset.hash = imageHash;
}

// Store friend categories for filtering
let friendCategories = [];

// Store friends data for category filtering
let friendsData = {};

// Export friends data for access by other modules
export { friendsData };

// Dependencies that need to be injected
let currentActiveUser = null;
let ShowDetailsWrapper = null;
let DetailsType = null;

// Function to initialize dependencies
export function initializeFriendsModule(dependencies) {
    currentActiveUser = dependencies.currentActiveUser;
    ShowDetailsWrapper = dependencies.ShowDetailsWrapper;
    DetailsType = dependencies.DetailsType;
}

// Function to update current active user
export function updateCurrentActiveUser(user) {
    currentActiveUser = user;
}

// Function to create friends list category headers
export function createFriendsListCategory(title) {
    const element = document.createElement('p');
    element.classList.add('friend-sidebar-header');
    element.textContent = title;
    return element;
}

// Function to get friend status information
export function getFriendStatus(friend) {
    if (!friend?.isOnline) return { name: 'Offline', type: null };
    if (!friend.isConnected) return { name: '', type: 'Offline Instance' };
    if (!friend.instance) return { name: '', type: 'Private Instance' };
    if (friend.instance.name) return {
        name: friend.instance.name,
        type: GetPrivacyLevelName(friend.instance.privacy),
    };
    return { name: 'Unknown', type: null };
}

// Helper function for privacy level names (copied from main file)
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

// Function to load friend categories and update filter buttons
export async function loadFriendCategories() {
    try {
        const categories = await window.API.getCategories();
        if (categories && categories.friends) {
            friendCategories = categories.friends;
            updateFriendFilterButtons();
        }
    } catch (error) {
        log('Failed to load friend categories:');
        log(error);
        // Fallback to default buttons if categories fail to load
        friendCategories = [];
        updateFriendFilterButtons();
    }
}

// Function to update friend filter buttons based on categories
function updateFriendFilterButtons() {
    const filterControlsContainer = document.querySelector('.friends-filter-controls');
    if (!filterControlsContainer) return;

    // Clear existing buttons
    filterControlsContainer.innerHTML = '';

    // Always add "All" button
    const allButton = createElement('button', {
        className: 'filter-button active',
        innerHTML: '<span class="material-symbols-outlined">group</span>All',
        onClick: () => handleFriendFilterClick('all', allButton)
    });
    allButton.dataset.filter = 'all';
    filterControlsContainer.appendChild(allButton);

    // Add "Online" button
    const onlineButton = createElement('button', {
        className: 'filter-button',
        innerHTML: '<span class="material-symbols-outlined">circle</span>Online',
        onClick: () => handleFriendFilterClick('online', onlineButton)
    });
    onlineButton.dataset.filter = 'online';
    filterControlsContainer.appendChild(onlineButton);

    // Add category buttons from API
    friendCategories.forEach(category => {
        // Skip the default online/offline categories as we handle them differently
        if (category.id === 'frndonline' || category.id === 'frndoffline') {
            return;
        }

        const categoryButton = createElement('button', {
            className: 'filter-button',
            innerHTML: `<span class="material-symbols-outlined">label</span>${apiTextHtml(category.name)}`,
            onClick: () => handleFriendFilterClick(category.id, categoryButton)
        });
        categoryButton.dataset.filter = category.id;
        filterControlsContainer.appendChild(categoryButton);
    });
}

// Function to handle friend filter button clicks
function handleFriendFilterClick(filterType, clickedButton) {
    // Remove active class from all filter buttons
    document.querySelectorAll('.friends-filter-controls .filter-button').forEach(btn => {
        btn.classList.remove('active');
    });
    
    // Add active class to clicked button
    clickedButton.classList.add('active');
    
    // Apply the filter
    applyFriendFilter(filterType);
}

// Function to apply friend filtering based on selected filter
function applyFriendFilter(filterType) {
    const filterText = document.querySelector('.friends-filter').value.toLowerCase();
    const friendCards = document.querySelectorAll('.friend-list-node');
    
    friendCards.forEach(card => {
        const isOnline = card.querySelector('.status-indicator:not(.offline)');
        const friendName = card.querySelector('.friend-name').textContent.toLowerCase();
        const matchesText = filterText === '' || friendName.includes(filterText);
        
        let matchesButtonFilter = false;
        
        // Check if friend matches button filter
        if (filterType === 'all') {
            matchesButtonFilter = true;
        } else if (filterType === 'online') {
            matchesButtonFilter = isOnline;
        } else {
            // The visible name may be decoded or shared by several users.
            const friendData = friendsData[card.dataset.friendId];
            
            if (friendData && friendData.categories && Array.isArray(friendData.categories)) {
                matchesButtonFilter = friendData.categories.includes(filterType);
                // Debug logging
                if (filterType !== 'all' && filterType !== 'online') {
                    log(`Friend: ${friendName}, Categories: ${JSON.stringify(friendData.categories)}, Filter: ${filterType}, Matches: ${matchesButtonFilter}`);
                }
            } else {
                // If no categories or friend not found, don't show for category filters
                matchesButtonFilter = false;
            }
        }
        
        // Show card only if it matches both text and button filters
        if (matchesText && matchesButtonFilter) {
            card.style.display = '';
            card.classList.remove('filtered-item');
        } else {
            card.style.display = 'none';
            card.classList.add('filtered-item');
        }
    });
}

// Export the filter function so it can be called from event listeners
export { applyFriendFilter };

// Function to handle friends refresh
export function handleFriendsRefresh(friends, isRefresh) {
    log('Friends Refresh! isRefresh: ' + isRefresh);
    log(friends);

    // Store friends data globally for category filtering
    friendsData = {};
    friends.forEach(friend => {
        friendsData[friend.id] = friend;
    });

    const friendsBarNode = document.querySelector('.friends-sidebar-container');
    const friendsListNode = document.querySelector('.friends-wrapper');

    const sidebarScroll = friendsBarNode.scrollTop;
    const listScroll = friendsListNode.scrollTop;
    let totalFriends = 0;

    // Friends Sidebar Categories (ordered as they should appear)
    const categories = {
        group: null,
        public: null,
        groupPublic: null,
        friendsOfFriends: null,
        friendsOfGroup: null,
        friendsOnly: null,
        anyoneCanInvite: null,
        ownerOnlyInvite: null,
        privateInstance: null,
        offlineInstance: null,
    };

    // Prep by assigning nodes to the categories
    for (const key in categories) {
        categories[key] = createElement('div', { className: 'friend-sidebar-category-group' });
    }

    // Instance type to category map
    const instanceTypeToCategoryKey = {
        'Group': 'group',
        'Public': 'public',
        'Group Public': 'groupPublic',
        'Friends of Friends': 'friendsOfFriends',
        'Friends of Group': 'friendsOfGroup',
        'Friends Only': 'friendsOnly',
        'Everyone Can Invite': 'anyoneCanInvite',
        'Owner Must Invite': 'ownerOnlyInvite',
        'Private Instance': 'privateInstance',
        'Offline Instance': 'offlineInstance',
    };

    // Private / Offline Instance entries don't expose the world they're in, so
    // they get a flat list under their type. Everything else is sub-grouped by
    // specific instance so multiple Public instances surface as distinct buckets.
    const FLAT_ONLY_TYPES = new Set(['Private Instance', 'Offline Instance']);

    // Per-category buckets built during the loop, rendered after. Each bucket
    // can hold a flat list and/or sub-buckets keyed by instance id.
    const categoryBuckets = {};
    for (const key in categories) {
        categoryBuckets[key] = {
            typeLabel: null,
            flat: [],
            byInstance: new Map(), // instanceId -> { name, nodes: [] }
        };
    }

    // Clear all children (this event sends all friends, we so can empty our previous state)
    friendsBarNode.replaceChildren();
    friendsListNode.replaceChildren();

    // Sort friends alphabetically regardless of case
    friends.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));

    // Array to collect all friend cards before adding to DOM
    const friendCards = [];

    for (const friend of friends) {
        const { name, type } = getFriendStatus(friend);
        const instanceTypeStr = type ? `${type}` : '';
        const onlineFriendInPrivateClass = friend.instance ? '' : 'friend-is-offline';

        // Use cached image or fall back to placeholder
        const friendImgSrc = getCachedImage(friend.imageHash);

        // Setting up the HTMLElement used for the Online Friends panel.
        if (friend.isOnline) {
            totalFriends = totalFriends + 1;
            let onlineFriendNode = createElement('div', {
                className: 'friends-sidebar--online-friend-node',
                innerHTML:
                    `<img class="online-friend-node--image" src="${escapeHtml(friendImgSrc)}" data-hash="${escapeHtml(friend.imageHash)}"/>
                    <p class="online-friend-node--name">${apiTextHtml(friend.name)}</p>
                    <p class="online-friend-node--status ${onlineFriendInPrivateClass}">${instanceTypeStr}</p>
                    <p class="online-friend-node--world" data-tooltip="${apiTextHtml(name)}">${apiTextHtml(name)}</p>`,
                onClick: () => ShowDetailsWrapper(DetailsType.User, friend.id),
            });

            // Auto-shrink the three info rows so long names/worlds don't wrap
            // to a new line. Each row is its own grid cell, so measureSelf is
            // the correct anchor for the available width.
            applyAutoFitFont(onlineFriendNode.querySelector('.online-friend-node--name'),
                { maxFontSize: 18, minFontSize: 10, measureSelf: true });
            applyAutoFitFont(onlineFriendNode.querySelector('.online-friend-node--status'),
                { maxFontSize: 11, minFontSize: 8, measureSelf: true });
            applyAutoFitFont(onlineFriendNode.querySelector('.online-friend-node--world'),
                { maxFontSize: 11, minFontSize: 8, measureSelf: true });

            // Bucket by category, sub-grouping by specific instance where the
            // world is known. Friends without resolvable instance info fall
            // back into the flat list for the category.
            const categoryKey = instanceTypeToCategoryKey[instanceTypeStr];
            if (categoryKey) {
                const bucket = categoryBuckets[categoryKey];
                bucket.typeLabel = instanceTypeStr;
                const canSubGroup = !FLAT_ONLY_TYPES.has(instanceTypeStr) && friend.instance?.id;
                if (canSubGroup) {
                    const instanceId = friend.instance.id;
                    let group = bucket.byInstance.get(instanceId);
                    if (!group) {
                        const decodedName = decodeHtmlEntities(friend.instance.name) || 'Unknown Instance';
                        group = { name: decodedName, nodes: [] };
                        bucket.byInstance.set(instanceId, group);
                    }
                    group.nodes.push(onlineFriendNode);
                } else {
                    bucket.flat.push(onlineFriendNode);
                }
            } else {
                friendsBarNode.appendChild(onlineFriendNode);
            }
        }

        // Setting up the HTMLElement used for the Friends List page.
        const offlineFriendClass = friend.isOnline ? '' : 'friend-is-offline';

        // Status indicator (top-left pill — the sole online/offline cue now)
        const statusIndicator = friend.isOnline
            ? '<div class="status-indicator"><span class="material-symbols-outlined">circle</span>Online</div>'
            : '<div class="status-indicator offline"><span class="material-symbols-outlined">circle</span>Offline</div>';

        // Badge indicator (if present)
        let badgeIndicator = '';
        if (friend.featuredBadge && friend.featuredBadge.name && friend.featuredBadge.name !== 'No badge featured') {
            badgeIndicator = `<div class="badge-indicator">
                <span class="material-symbols-outlined">workspace_premium</span>
                ${apiTextHtml(friend.featuredBadge.name)}
            </div>`;
        }

        // Build stacked status rows. Type row covers privacy / instance state
        // ("Public", "Private Instance", ...); world row names the world if any.
        // For plain offline friends we hide both rows — the top-left status
        // pill already conveys that.
        const showWorldRow = name && name !== 'Offline';
        const typeRowHtml = type
            ? `<div class="friend-status-row friend-status-type-row">
                   <span class="material-symbols-outlined">${getInstanceTypeIcon(type)}</span>
                   <span>${type}</span>
               </div>`
            : '';
        const worldRowHtml = showWorldRow
            ? `<div class="friend-status-row friend-status-world-row">
                   <span class="material-symbols-outlined">pin_drop</span>
                   <span>${apiTextHtml(name)}</span>
               </div>`
            : '';
        const statusDetailsHtml = (typeRowHtml || worldRowHtml)
            ? `<div class="friend-status-details ${offlineFriendClass}">${typeRowHtml}${worldRowHtml}</div>`
            : '';

        const currentCategories = friend.categories || [];
        const isFavouritedClass = currentCategories.length > 0 ? ' active' : '';

        // Create the friend card with the same structure as search results
        let friendCard = createElement('div', {
            className: 'friend-list-node',
            innerHTML: `
                ${badgeIndicator}
                <div class="thumbnail-container">
                    <img src="${escapeHtml(friendImgSrc)}" data-hash="${escapeHtml(friend.imageHash)}" class="hidden"/>
                    ${statusIndicator}
                    <div class="card-quick-actions">
                        <button type="button" class="card-quick-action notification-toggle" data-tooltip="Notifications off">
                            <span class="material-symbols-outlined">notifications_off</span>
                        </button>
                        <button type="button" class="card-quick-action favourite-toggle${isFavouritedClass}" data-tooltip="Manage favourite categories">
                            <span class="material-symbols-outlined">favorite</span>
                        </button>
                    </div>
                </div>
                <div class="friend-content">
                    <p class="friend-name">${apiTextHtml(friend.name)}</p>
                    ${statusDetailsHtml}
                </div>
            `,
            onClick: () => ShowDetailsWrapper(DetailsType.User, friend.id),
        });

        friendCard.dataset.friendId = friend.id;

        // Set placeholder background image and data-hash directly on the container
        const thumbnailContainer = friendCard.querySelector('.thumbnail-container');
        setImageSource(thumbnailContainer, friend.imageHash, true);

        // Auto-fit the friend name to one line: keeps the 16px max from the
        // shared .friend-name rule, scales down for long names instead of wrapping.
        applyAutoFitFont(friendCard.querySelector('.friend-name'), { maxFontSize: 16, minFontSize: 10 });

        // Notification toggle — fetch initial state in the background, then
        // mirror the details-page button's enabled/disabled visual state.
        const notificationButton = friendCard.querySelector('.notification-toggle');
        let notificationEnabled = false;
        const renderNotificationState = () => {
            notificationButton.querySelector('.material-symbols-outlined').textContent =
                notificationEnabled ? 'notifications_active' : 'notifications_off';
            notificationButton.classList.toggle('active', notificationEnabled);
            notificationButton.dataset.tooltip = notificationEnabled ? 'Notifications on' : 'Notifications off';
        };
        window.API.isFriendNotificationEnabled(friend.id).then(enabled => {
            notificationEnabled = enabled;
            renderNotificationState();
        }).catch(err => log(`Failed to read notification state for ${friend.id}: ${err}`));

        notificationButton.addEventListener('click', async (e) => {
            e.stopPropagation();
            try {
                const newState = !notificationEnabled;
                await window.API.setFriendNotification(friend.id, newState);
                notificationEnabled = newState;
                renderNotificationState();
                pushToast(`Friend notifications ${newState ? 'enabled' : 'disabled'} for ${friend.name}`, 'confirm');
            } catch (error) {
                log(`Failed to toggle notification for ${friend.id}: ${error}`);
                pushToast('Failed to update notification settings', 'error');
            }
        });

        // Favourite quick-action — opens the same modal as the details page.
        const favouriteButton = friendCard.querySelector('.favourite-toggle');
        favouriteButton.addEventListener('click', (e) => {
            e.stopPropagation();
            showFavouritesModal('user', friend.id, friend.name, currentCategories, createElement, refreshContentAfterFavoritesUpdate);
        });

        friendCards.push(friendCard);
    }

    // Add all friend cards to the DOM at once
    friendsListNode.append(...friendCards);
    applyTooltips();

    // After getting all friends statuses, populate the Friends Sidebar in order
    // of Categories. Within sub-groupable categories we emit one sub-header per
    // distinct instance (sorted alphabetically by world name); the friends array
    // was already sorted A-Z above so each bucket's nodes preserve that order.
    for (const key in categories) {
        const category = categories[key];
        const bucket = categoryBuckets[key];
        const subGroupTotal = Array.from(bucket.byInstance.values())
            .reduce((sum, g) => sum + g.nodes.length, 0);
        const total = bucket.flat.length + subGroupTotal;
        if (total === 0) continue;

        category.appendChild(createFriendsListCategory(`${bucket.typeLabel} - ${total}`));

        const instanceGroups = Array.from(bucket.byInstance.values())
            .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
        for (const group of instanceGroups) {
            const subHeader = createElement('p', {
                className: 'friend-sidebar-subheader',
                textContent: `${group.name} - ${group.nodes.length}`,
            });
            category.appendChild(subHeader);
            for (const node of group.nodes) category.appendChild(node);
        }
        // Append any flat overflow (only expected for FLAT_ONLY_TYPES or
        // friends without a resolvable instance id).
        for (const node of bucket.flat) category.appendChild(node);

        friendsBarNode.appendChild(category);
    }

    applyFriendFilter(document.querySelector('.friends-filter-controls .filter-button.active')?.dataset.filter || 'all');
    friendsBarNode.scrollTop = sidebarScroll;
    friendsListNode.scrollTop = listScroll;

    // Update the Total Friend Counter :)
    document.querySelector('#friend-count').textContent = totalFriends;
}

// Function to initialize friends page when navigating to it
export function initializeFriendsPage() {
    const filterInput = document.querySelector('.friends-filter');
    filterInput.value = '';
    
    // Remove filtered class from all friends
    document.querySelectorAll('.friend-list-node').forEach((e) => {
        e.classList.remove('filtered-item');
        e.style.display = '';
    });
    
    // Load friend categories and reset filter controls
    loadFriendCategories().then(() => {
        // Reset to "All" filter after categories are loaded
        const allButton = document.querySelector('.friends-filter-controls .filter-button[data-filter="all"]');
        if (allButton) {
            handleFriendFilterClick('all', allButton);
        }
    });
    
    // Make sure all friend cards are visible
    document.querySelectorAll('.friend-list-node').forEach(card => {
        card.style.display = '';
        card.classList.remove('filtered-item');
    });
    
    // Scroll to top of friends page
    const friendsWrapper = document.querySelector('.friends-wrapper');
    if (friendsWrapper) {
        friendsWrapper.scrollTo({ top: 0, behavior: 'smooth' });
    }
}

// Function to setup friends text filter event listener
export function setupFriendsTextFilter() {
    const friendsFilter = document.querySelector('.friends-filter');
    if (friendsFilter) {
        friendsFilter.addEventListener('input', (event) => {
            const filterText = event.target.value.toLowerCase();
            const activeButtonFilter = document.querySelector('.friends-filter-controls .filter-button.active')?.dataset.filter || 'all';
            
            // Use the applyFriendFilter function
            applyFriendFilter(activeButtonFilter);
        });
    }
}

// ================
// AVATARS SECTION
// ================

// Store avatar categories for filtering
let avatarCategories = [];

// Store avatars data for category filtering
let avatarsData = {};

// Export data objects for access by discover functions
export { avatarsData };

// Function to load avatar categories and update filter buttons
export async function loadAvatarCategories() {
    try {
        const categories = await window.API.getCategories();
        if (categories && categories.avatars) {
            // Filter out the categories we want to ignore
            avatarCategories = categories.avatars.filter(category => 
                !['avtrpublic', 'avtr_new', 'avtr_recently'].includes(category.id)
            );
            updateAvatarFilterButtons();
        }
    } catch (error) {
        log('Failed to load avatar categories:');
        log(error);
        // Fallback to default buttons if categories fail to load
        avatarCategories = [];
        updateAvatarFilterButtons();
    }
}

// Function to update avatar filter buttons based on categories
function updateAvatarFilterButtons() {
    const filterControlsContainer = document.querySelector('.avatars-filter-controls');
    if (!filterControlsContainer) return;

    // Clear existing buttons
    filterControlsContainer.innerHTML = '';

    // Add "My Avatars" button (using avtrmine category)
    const myAvatarsButton = createElement('button', {
        className: 'filter-button active',
        innerHTML: '<span class="material-symbols-outlined">emoji_people</span>My Avatars',
        onClick: () => handleAvatarFilterClick('avtrmine', myAvatarsButton)
    });
    myAvatarsButton.dataset.filter = 'avtrmine';
    filterControlsContainer.appendChild(myAvatarsButton);

    // Add "Shared With Me" button (using avtrshared category)
    const sharedButton = createElement('button', {
        className: 'filter-button',
        innerHTML: '<span class="material-symbols-outlined">share</span>Shared With Me',
        onClick: () => handleAvatarFilterClick('avtrshared', sharedButton)
    });
    sharedButton.dataset.filter = 'avtrshared';
    filterControlsContainer.appendChild(sharedButton);

    // Add user-created category buttons (those starting with 'avatars_')
    avatarCategories.forEach(category => {
        // Only add user-created categories (those starting with 'avatars_')
        if (category.id.startsWith('avatars_')) {
            const categoryButton = createElement('button', {
                className: 'filter-button',
                innerHTML: `<span class="material-symbols-outlined">label</span>${apiTextHtml(category.name)}`,
                onClick: () => handleAvatarFilterClick(category.id, categoryButton)
            });
            categoryButton.dataset.filter = category.id;
            filterControlsContainer.appendChild(categoryButton);
        }
    });
}

// Function to handle avatar filter button clicks
function handleAvatarFilterClick(filterType, clickedButton) {
    // Remove active class from all filter buttons
    document.querySelectorAll('.avatars-filter-controls .filter-button').forEach(btn => {
        btn.classList.remove('active');
    });
    
    // Add active class to clicked button
    clickedButton.classList.add('active');
    
    // Apply the filter to existing data
    applyAvatarFilter(filterType);
}

// Function to apply avatar filtering based on selected filter
function applyAvatarFilter(filterType) {
    const filterText = document.querySelector('#avatars-filter').value.toLowerCase();
    const avatarCards = document.querySelectorAll('.avatars-wrapper--avatars-node');
    
    avatarCards.forEach(card => {
        const avatarName = card.querySelector('.card-name').textContent.toLowerCase();
        const matchesText = filterText === '' || avatarName.includes(filterText);
        
        let matchesButtonFilter = false;
        
        // Get the avatar name
        const avatarNameElement = card.querySelector('.card-name');
        const avatarNameText = avatarNameElement.textContent;
        
        // Find the avatar in our avatars data by id
        const avatarData = avatarsData[card.dataset.id];
        card.style.order = avatarData?.categoryPositions?.[filterType] ?? '';
        
        if (avatarData) {
            log(`Avatar: ${avatarNameText}, Categories: ${JSON.stringify(avatarData.categories)}, Filter: ${filterType}`);
            
            if (avatarData.categories && Array.isArray(avatarData.categories)) {
                matchesButtonFilter = avatarData.categories.includes(filterType);
            } else {
                // If no categories array exists, show for 'avtrmine' filter (assume it's user's avatar)
                matchesButtonFilter = filterType === 'avtrmine';
                log(`Avatar ${avatarNameText} has no categories, treating as ${filterType === 'avtrmine' ? 'owned' : 'not owned'}`);
            }
        } else {
            // If avatar not found in data, show for 'avtrmine' filter as fallback
            matchesButtonFilter = filterType === 'avtrmine';
            log(`Avatar ${avatarNameText} not found in avatarsData, treating as ${filterType === 'avtrmine' ? 'owned' : 'not owned'}`);
        }
        
        // Show card only if it matches both text and button filters
        if (matchesText && matchesButtonFilter) {
            card.style.display = '';
            card.classList.remove('filtered-item');
        } else {
            card.style.display = 'none';
            card.classList.add('filtered-item');
        }
    });
}

// Export the filter function so it can be called from event listeners
export { applyAvatarFilter };

// Function to handle active user avatars refresh
export function handleAvatarsRefresh(ourAvatars) {
    log('[On] GetActiveUserAvatars');
    log(ourAvatars);

    // Store avatars data globally for category filtering
    // Clear the existing object and repopulate it instead of reassigning
    // This preserves the exported reference
    Object.keys(avatarsData).forEach(key => delete avatarsData[key]);
    ourAvatars.forEach(avatar => {
        avatarsData[avatar.id] = avatar;
    });

    log(`Loaded ${ourAvatars.length} avatars into avatarsData:`, avatarsData);

    const avatarDisplayNode = document.querySelector('.avatars-wrapper');
    let docFragment = document.createDocumentFragment();

    for (const ourAvatar of ourAvatars) {
        // Use cached image or placeholder
        const imgSrc = getCachedImage(ourAvatar.imageHash);

        // Create card similar to search and friends layout
        const avatarCategoryIds = ourAvatar.categories || [];
        const avatarFavouritedClass = avatarCategoryIds.length > 0 ? ' active' : '';
        const avatarNode = createElement('div', {
            className: 'avatars-wrapper--avatars-node card-node',
            innerHTML: `
                <div class="thumbnail-container">
                    <img src="${escapeHtml(imgSrc)}" data-hash="${escapeHtml(ourAvatar.imageHash)}" class="hidden"/>
                    <div class="card-quick-actions">
                        <button type="button" class="card-quick-action favourite-toggle${avatarFavouritedClass}" data-tooltip="Manage favourite categories">
                            <span class="material-symbols-outlined">favorite</span>
                        </button>
                    </div>
                </div>
                <div class="card-content">
                    <p class="card-name">${apiTextHtml(ourAvatar.name)}</p>
                    <div class="card-detail">
                        <span class="material-symbols-outlined">emoji_people</span>Avatar
                    </div>
                </div>
            `,
            onClick: () => ShowDetailsWrapper(DetailsType.Avatar, ourAvatar.id),
        });

        // Set placeholder background image and data-hash directly on the container
        const thumbnailContainer = avatarNode.querySelector('.thumbnail-container');
        setImageSource(thumbnailContainer, ourAvatar.imageHash, true);
        avatarNode.dataset.id = ourAvatar.id;

        // Wire favourite quick-action
        const avatarFavouriteButton = avatarNode.querySelector('.favourite-toggle');
        avatarFavouriteButton.addEventListener('click', (e) => {
            e.stopPropagation();
            showFavouritesModal('avatar', ourAvatar.id, ourAvatar.name, avatarCategoryIds, createElement, refreshContentAfterFavoritesUpdate);
        });

        // Auto-fit name to one line
        applyAutoFitFont(avatarNode.querySelector('.card-name'), { maxFontSize: 16, minFontSize: 10 });

        docFragment.appendChild(avatarNode);
    }

    avatarDisplayNode.replaceChildren(docFragment);
    
    log(`Created ${ourAvatars.length} avatar cards in DOM`);
    
    // Hide loading state and show wrapper
    const loadingElement = document.querySelector('.avatars-loading');
    const wrapperElement = document.querySelector('.avatars-wrapper');
    if (loadingElement) {
        loadingElement.classList.add('hidden');
    }
    if (wrapperElement) {
        wrapperElement.style.display = '';
    }
    
    // Set loaded attribute and remove loading attribute
    const displayElement = document.querySelector('#display-avatars');
    if (displayElement) {
        displayElement.setAttribute('loaded-avatars', '');
        displayElement.removeAttribute('loading-avatars');
    }
    
    // Apply the current active filter after loading avatars, but only if filter buttons exist
    const activeFilterButton = document.querySelector('.avatars-filter-controls .filter-button.active');
    if (activeFilterButton) {
        const activeFilter = activeFilterButton.dataset.filter;
        log(`Applying active filter: ${activeFilter}`);
        applyAvatarFilter(activeFilter);
    } else {
        log('No active filter button found, showing all avatars');
        // If no filter buttons exist yet, show all avatars
        document.querySelectorAll('.avatars-wrapper--avatars-node').forEach(card => {
            card.style.display = '';
            card.classList.remove('filtered-item');
        });
    }
}

// Function to initialize avatars page when navigating to it
export function initializeAvatarsPage() {
    const filterInput = document.querySelector('#avatars-filter');
    if (filterInput) {
        filterInput.value = '';
    }
    
    // Remove filtered class from all avatars
    document.querySelectorAll('.avatars-wrapper--avatars-node').forEach((e) => {
        e.classList.remove('filtered-item');
        e.style.display = '';
    });
    
    // Only hide loading state and show wrapper if content has been loaded before
    const displayElement = document.querySelector('#display-avatars');
    if (displayElement && displayElement.hasAttribute('loaded-avatars') && !displayElement.hasAttribute('loading-avatars')) {
        const loadingElement = document.querySelector('.avatars-loading');
        const wrapperElement = document.querySelector('.avatars-wrapper');
        if (loadingElement) {
            loadingElement.classList.add('hidden');
        }
        if (wrapperElement && wrapperElement.children.length > 0) {
            wrapperElement.style.display = '';
        }
    }
    
    // Load avatar categories and reset filter controls
    loadAvatarCategories().then(() => {
        // Reset to "My Avatars" filter after categories are loaded
        const myAvatarsButton = document.querySelector('.avatars-filter-controls .filter-button[data-filter="avtrmine"]');
        if (myAvatarsButton) {
            handleAvatarFilterClick('avtrmine', myAvatarsButton);
        }
    });
    
    // Make sure all avatar cards are visible initially
    document.querySelectorAll('.avatars-wrapper--avatars-node').forEach(card => {
        card.style.display = '';
        card.classList.remove('filtered-item');
    });
    
    // Scroll to top of avatars page
    const avatarsWrapper = document.querySelector('.avatars-wrapper');
    if (avatarsWrapper) {
        avatarsWrapper.scrollTo({ top: 0, behavior: 'smooth' });
    }
}

// Function to setup avatars text filter event listener
export function setupAvatarsTextFilter() {
    const avatarsFilter = document.querySelector('#avatars-filter');
    if (avatarsFilter) {
        avatarsFilter.addEventListener('input', (event) => {
            const activeButtonFilter = document.querySelector('.avatars-filter-controls .filter-button.active')?.dataset.filter || 'avtrmine';
            
            // Use the applyAvatarFilter function
            applyAvatarFilter(activeButtonFilter);
        });
    }
}

// ==============
// WORLDS SECTION
// ==============

// Store world categories for filtering
let worldCategories = [];

// Store worlds data for category filtering
let worldsData = {};

// Export worlds data for access by discover functions
export { worldsData };

// Function to load world categories and update filter buttons
export async function loadWorldCategories() {
    try {
        const categories = await window.API.getCategories();
        log('Raw categories from API:');
        log(categories);
        
        if (categories && categories.worlds) {
            log('World categories before filtering:');
            log(categories.worlds);
            
            // Filter out the categories we want to ignore
            worldCategories = categories.worlds.filter(category => 
                !['wrldactive', 'wrldnew', 'wrldtrending', 'wrldavatars', 'wrldpublic', 'wrldrecentlyupdated'].includes(category.id)
            );
            
            log('World categories after filtering:');
            log(worldCategories);
            updateWorldFilterButtons();
        } else {
            log('No world categories found in API response');
            worldCategories = [];
            updateWorldFilterButtons();
        }
    } catch (error) {
        log('Failed to load world categories:');
        log(error);
        // Fallback to default buttons if categories fail to load
        worldCategories = [];
        updateWorldFilterButtons();
    }
}

// Function to update world filter buttons based on categories
function updateWorldFilterButtons() {
    const filterControlsContainer = document.querySelector('.worlds-filter-controls');
    if (!filterControlsContainer) {
        log('No worlds filter controls container found');
        return;
    }

    log('Updating world filter buttons...');

    // Clear existing buttons
    filterControlsContainer.innerHTML = '';

    // Add "My Worlds" button (using wrldmine category)
    const myWorldsButton = createElement('button', {
        className: 'filter-button active',
        innerHTML: '<span class="material-symbols-outlined">language</span>My Worlds',
        onClick: () => handleWorldFilterClick('wrldmine', myWorldsButton)
    });
    myWorldsButton.dataset.filter = 'wrldmine';
    filterControlsContainer.appendChild(myWorldsButton);
    log('Added "My Worlds" button');

    // Add user-created category buttons (those starting with 'worlds_')
    let userCategoryCount = 0;
    worldCategories.forEach(category => {
        // Only add user-created categories (those starting with 'worlds_')
        if (category.id.startsWith('worlds_')) {
            const categoryButton = createElement('button', {
                className: 'filter-button',
                innerHTML: `<span class="material-symbols-outlined">label</span>${apiTextHtml(category.name)}`,
                onClick: () => handleWorldFilterClick(category.id, categoryButton)
            });
            categoryButton.dataset.filter = category.id;
            filterControlsContainer.appendChild(categoryButton);
            userCategoryCount++;
            log(`Added user category button: ${category.name} (${category.id})`);
        }
    });
    
    log(`Total buttons created: 1 default + ${userCategoryCount} user categories`);
}

// Function to handle world filter button clicks
function handleWorldFilterClick(filterType, clickedButton) {
    // Remove active class from all filter buttons
    document.querySelectorAll('.worlds-filter-controls .filter-button').forEach(btn => {
        btn.classList.remove('active');
    });
    
    // Add active class to clicked button
    clickedButton.classList.add('active');
    
    log(`World filter clicked: ${filterType}`);
    
    // Apply the filter to existing data (like avatars and props)
    applyWorldFilter(filterType);
}

// Function to apply world filtering based on selected filter
function applyWorldFilter(filterType) {
    const filterText = document.querySelector('#worlds-filter').value.toLowerCase();
    const worldCards = document.querySelectorAll('.worlds-wrapper--worlds-node');
    
    worldCards.forEach(card => {
        const worldName = card.querySelector('.card-name').textContent.toLowerCase();
        const matchesText = filterText === '' || worldName.includes(filterText);
        
        let matchesButtonFilter = false;
        
        // Get the world name
        const worldNameElement = card.querySelector('.card-name');
        const worldNameText = worldNameElement.textContent;
        
        // Find the world in our worlds data by id
        const worldData = worldsData[card.dataset.id];
        card.style.order = worldData?.categoryPositions?.[filterType] ?? '';
        
        if (worldData && worldData.categories && Array.isArray(worldData.categories)) {
            matchesButtonFilter = worldData.categories.includes(filterType);
            log(`World: ${worldNameText}, Categories: ${JSON.stringify(worldData.categories)}, Filter: ${filterType}, Matches: ${matchesButtonFilter}`);
        } else {
            // If no categories found, only show for fallback cases where we know the world should match
            // For "wrldmine" filter, we shouldn't show worlds without proper category data
            // For custom categories, we also shouldn't show worlds without categories
            matchesButtonFilter = false;
            log(`World ${worldNameText} has no categories or not found in worldsData, hiding for filter: ${filterType}`);
        }
        
        // Show card only if it matches both text and button filters
        if (matchesText && matchesButtonFilter) {
            card.style.display = '';
            card.classList.remove('filtered-item');
        } else {
            card.style.display = 'none';
            card.classList.add('filtered-item');
        }
    });
}

// Export the filter function so it can be called from event listeners
export { applyWorldFilter };

// Function to handle active user worlds refresh
export function handleWorldsRefresh(ourWorlds) {
    log('[On] GetActiveUserWorlds');
    log(ourWorlds);

    // Store worlds data globally for category filtering
    // Clear the existing object and repopulate it instead of reassigning
    // This preserves the exported reference
    Object.keys(worldsData).forEach(key => delete worldsData[key]);
    ourWorlds.forEach(world => {
        worldsData[world.id] = world;
    });

    log(`Loaded ${ourWorlds.length} worlds into worldsData:`, worldsData);

    const worldDisplayNode = document.querySelector('.worlds-wrapper');
    let docFragment = document.createDocumentFragment();

    for (const ourWorld of ourWorlds) {
        // Use cached image or placeholder
        const imgSrc = getCachedImage(ourWorld.imageHash);

        // Player count indicator for worlds
        const playerCount = ourWorld.playerCount?
            `<div class="player-count-indicator">
                <span class="material-symbols-outlined">group</span>${escapeHtml(ourWorld.playerCount)}
            </div>` : '';

        // Create card similar to search and friends layout
        const worldCategoryIds = ourWorld.categories || [];
        const worldFavouritedClass = worldCategoryIds.length > 0 ? ' active' : '';
        const worldNode = createElement('div', {
            className: 'worlds-wrapper--worlds-node card-node',
            innerHTML: `
                ${playerCount}
                <div class="thumbnail-container">
                    <img src="${escapeHtml(imgSrc)}" data-hash="${escapeHtml(ourWorld.imageHash)}" class="hidden"/>
                    <div class="card-quick-actions">
                        <button type="button" class="card-quick-action favourite-toggle${worldFavouritedClass}" data-tooltip="Manage favourite categories">
                            <span class="material-symbols-outlined">favorite</span>
                        </button>
                    </div>
                </div>
                <div class="card-content">
                    <p class="card-name">${apiTextHtml(ourWorld.name)}</p>
                    <div class="card-detail">
                        <span class="material-symbols-outlined">language</span>World
                    </div>
                </div>
            `,
            onClick: () => ShowDetailsWrapper(DetailsType.World, ourWorld.id),
        });

        // Set placeholder background image and data-hash directly on the container
        const thumbnailContainer = worldNode.querySelector('.thumbnail-container');
        setImageSource(thumbnailContainer, ourWorld.imageHash, true);
        worldNode.dataset.id = ourWorld.id;

        // Wire favourite quick-action
        const worldFavouriteButton = worldNode.querySelector('.favourite-toggle');
        worldFavouriteButton.addEventListener('click', (e) => {
            e.stopPropagation();
            showFavouritesModal('world', ourWorld.id, ourWorld.name, worldCategoryIds, createElement, refreshContentAfterFavoritesUpdate);
        });

        // Auto-fit name to one line
        applyAutoFitFont(worldNode.querySelector('.card-name'), { maxFontSize: 16, minFontSize: 10 });

        docFragment.appendChild(worldNode);
    }

    worldDisplayNode.replaceChildren(docFragment);
    
    log(`Created ${docFragment.children.length} world cards in DOM`);
    
    // Hide loading state and show wrapper
    const loadingElement = document.querySelector('.worlds-loading');
    const wrapperElement = document.querySelector('.worlds-wrapper');
    if (loadingElement) {
        loadingElement.classList.add('hidden');
    }
    if (wrapperElement) {
        wrapperElement.style.display = '';
    }
    
    // Set loaded attribute and remove loading attribute
    const displayElement = document.querySelector('#display-worlds');
    if (displayElement) {
        displayElement.setAttribute('loaded-worlds', '');
        displayElement.removeAttribute('loading-worlds');
    }
    
    // Apply the current active filter after loading worlds, but only if filter buttons exist
    const activeFilterButton = document.querySelector('.worlds-filter-controls .filter-button.active');
    if (activeFilterButton) {
        const activeFilter = activeFilterButton.dataset.filter;
        log(`Applying active filter: ${activeFilter}`);
        applyWorldFilter(activeFilter);
    } else {
        log('No active filter button found, showing all worlds');
        // If no filter buttons exist yet, show all worlds
        document.querySelectorAll('.worlds-wrapper--worlds-node').forEach(card => {
            card.style.display = '';
            card.classList.remove('filtered-item');
        });
    }
}

// Function to initialize worlds page when navigating to it
export function initializeWorldsPage() {
    const filterInput = document.querySelector('#worlds-filter');
    if (filterInput) {
        filterInput.value = '';
    }
    
    // Remove filtered class from all worlds like avatars and props
    document.querySelectorAll('.worlds-wrapper--worlds-node').forEach((e) => {
        e.classList.remove('filtered-item');
        e.style.display = '';
    });
    
    // Only hide loading state and show wrapper if content has been loaded before
    const displayElement = document.querySelector('#display-worlds');
    if (displayElement && displayElement.hasAttribute('loaded-worlds') && !displayElement.hasAttribute('loading-worlds')) {
        const loadingElement = document.querySelector('.worlds-loading');
        const wrapperElement = document.querySelector('.worlds-wrapper');
        if (loadingElement) {
            loadingElement.classList.add('hidden');
        }
        if (wrapperElement && wrapperElement.children.length > 0) {
            wrapperElement.style.display = '';
        }
    }
    
    // Load world categories and reset filter controls
    loadWorldCategories().then(() => {
        // Reset to "My Worlds" filter after categories are loaded (like avatars and props)
        const myWorldsButton = document.querySelector('.worlds-filter-controls .filter-button[data-filter="wrldmine"]');
        if (myWorldsButton) {
            handleWorldFilterClick('wrldmine', myWorldsButton);
        }
    });
    
    // Make sure all world cards are visible initially (like avatars and props)
    document.querySelectorAll('.worlds-wrapper--worlds-node').forEach(card => {
        card.style.display = '';
        card.classList.remove('filtered-item');
    });
    
    // Scroll to top of worlds page
    const worldsWrapper = document.querySelector('.worlds-wrapper');
    if (worldsWrapper) {
        worldsWrapper.scrollTo({ top: 0, behavior: 'smooth' });
    }
}

// Function to setup worlds text filter event listener
export function setupWorldsTextFilter() {
    const worldsFilter = document.querySelector('#worlds-filter');
    if (worldsFilter) {
        worldsFilter.addEventListener('input', (event) => {
            const activeButtonFilter = document.querySelector('.worlds-filter-controls .filter-button.active')?.dataset.filter || 'wrldmine';
            
            // Use the applyWorldFilter function like avatars and props
            applyWorldFilter(activeButtonFilter);
        });
    }
}

// =============
// PROPS SECTION
// =============

// Store prop categories for filtering
let propCategories = [];

// Store props data for category filtering
let propsData = {};

// Export props data for access by discover functions
export { propsData };

// Function to load prop categories and update filter buttons
export async function loadPropCategories() {
    try {
        const categories = await window.API.getCategories();
        if (categories && categories.spawnables) {
            // Filter out the categories we want to ignore
            propCategories = categories.spawnables.filter(category => 
                !['proppublic', 'prop_new', 'prop_recently'].includes(category.id)
            );
            updatePropFilterButtons();
        }
    } catch (error) {
        log('Failed to load prop categories:');
        log(error);
        // Fallback to default buttons if categories fail to load
        propCategories = [];
        updatePropFilterButtons();
    }
}

// Function to update prop filter buttons based on categories
function updatePropFilterButtons() {
    const filterControlsContainer = document.querySelector('.props-filter-controls');
    if (!filterControlsContainer) return;

    // Clear existing buttons
    filterControlsContainer.innerHTML = '';

    // Add "My Props" button (using propmine category)
    const myPropsButton = createElement('button', {
        className: 'filter-button active',
        innerHTML: '<span class="material-symbols-outlined">view_in_ar</span>My Props',
        onClick: () => handlePropFilterClick('propmine', myPropsButton)
    });
    myPropsButton.dataset.filter = 'propmine';
    filterControlsContainer.appendChild(myPropsButton);

    // Add "Shared With Me" button (using propshared category)
    const sharedButton = createElement('button', {
        className: 'filter-button',
        innerHTML: '<span class="material-symbols-outlined">share</span>Shared With Me',
        onClick: () => handlePropFilterClick('propshared', sharedButton)
    });
    sharedButton.dataset.filter = 'propshared';
    filterControlsContainer.appendChild(sharedButton);

    // Add user-created category buttons (those starting with 'props_')
    propCategories.forEach(category => {
        // Only add user-created categories (those starting with 'props_')
        if (category.id.startsWith('props_')) {
            const categoryButton = createElement('button', {
                className: 'filter-button',
                innerHTML: `<span class="material-symbols-outlined">label</span>${apiTextHtml(category.name)}`,
                onClick: () => handlePropFilterClick(category.id, categoryButton)
            });
            categoryButton.dataset.filter = category.id;
            filterControlsContainer.appendChild(categoryButton);
        }
    });
}

// Function to handle prop filter button clicks
function handlePropFilterClick(filterType, clickedButton) {
    // Remove active class from all filter buttons
    document.querySelectorAll('.props-filter-controls .filter-button').forEach(btn => {
        btn.classList.remove('active');
    });
    
    // Add active class to clicked button
    clickedButton.classList.add('active');
    
    // Apply the filter
    applyPropFilter(filterType);
}

// Function to apply prop filtering based on selected filter
function applyPropFilter(filterType) {
    const filterText = document.querySelector('#props-filter').value.toLowerCase();
    const propCards = document.querySelectorAll('.props-wrapper--props-node');
    
    propCards.forEach(card => {
        const propName = card.querySelector('.card-name').textContent.toLowerCase();
        const matchesText = filterText === '' || propName.includes(filterText);
        
        let matchesButtonFilter = false;
        
        // Get the prop name
        const propNameElement = card.querySelector('.card-name');
        const propNameText = propNameElement.textContent;
        
        // Find the prop in our props data by id
        const propData = propsData[card.dataset.id];
        card.style.order = propData?.categoryPositions?.[filterType] ?? '';
        
        if (propData && propData.categories && Array.isArray(propData.categories)) {
            matchesButtonFilter = propData.categories.includes(filterType);
            // Debug logging
            log(`Prop: ${propNameText}, Categories: ${JSON.stringify(propData.categories)}, Filter: ${filterType}, Matches: ${matchesButtonFilter}`);
        } else {
            // If no categories found, only show for fallback cases where we know the prop should match
            // For "propmine" filter, we shouldn't show props without proper category data
            // For "propshared" and custom categories, we also shouldn't show props without categories
            matchesButtonFilter = false;
            log(`Prop ${propNameText} has no categories or not found in propsData, hiding for filter: ${filterType}`);
        }
        
        // Show card only if it matches both text and button filters
        if (matchesText && matchesButtonFilter) {
            card.style.display = '';
            card.classList.remove('filtered-item');
        } else {
            card.style.display = 'none';
            card.classList.add('filtered-item');
        }
    });
}

// Export the filter function so it can be called from event listeners
export { applyPropFilter };

// Function to handle active user props refresh
export function handlePropsRefresh(ourProps) {
    log('[On] GetActiveUserProps');
    log(ourProps);

    // Store props data globally for category filtering
    // Clear the existing object and repopulate it instead of reassigning
    // This preserves the exported reference
    Object.keys(propsData).forEach(key => delete propsData[key]);
    ourProps.forEach(prop => {
        propsData[prop.id] = prop;
    });

    const propDisplayNode = document.querySelector('.props-wrapper');
    let docFragment = document.createDocumentFragment();

    for (const ourProp of ourProps) {
        // Use cached image or placeholder
        const imgSrc = getCachedImage(ourProp.imageHash);

        // Create card similar to search and friends layout
        const propCategoryIds = ourProp.categories || [];
        const propFavouritedClass = propCategoryIds.length > 0 ? ' active' : '';
        const propNode = createElement('div', {
            className: 'props-wrapper--props-node card-node',
            innerHTML: `
                <div class="thumbnail-container">
                    <img src="${escapeHtml(imgSrc)}" data-hash="${escapeHtml(ourProp.imageHash)}" class="hidden"/>
                    <div class="card-quick-actions">
                        <button type="button" class="card-quick-action favourite-toggle${propFavouritedClass}" data-tooltip="Manage favourite categories">
                            <span class="material-symbols-outlined">favorite</span>
                        </button>
                    </div>
                </div>
                <div class="card-content">
                    <p class="card-name">${apiTextHtml(ourProp.name)}</p>
                    <div class="card-detail">
                        <span class="material-symbols-outlined">view_in_ar</span>Prop
                    </div>
                </div>
            `,
            onClick: () => ShowDetailsWrapper(DetailsType.Prop, ourProp.id),
        });

        // Set placeholder background image and data-hash directly on the container
        const thumbnailContainer = propNode.querySelector('.thumbnail-container');
        setImageSource(thumbnailContainer, ourProp.imageHash, true);
        propNode.dataset.id = ourProp.id;

        // Wire favourite quick-action
        const propFavouriteButton = propNode.querySelector('.favourite-toggle');
        propFavouriteButton.addEventListener('click', (e) => {
            e.stopPropagation();
            showFavouritesModal('prop', ourProp.id, ourProp.name, propCategoryIds, createElement, refreshContentAfterFavoritesUpdate);
        });

        // Auto-fit name to one line
        applyAutoFitFont(propNode.querySelector('.card-name'), { maxFontSize: 16, minFontSize: 10 });

        docFragment.appendChild(propNode);
    }

    propDisplayNode.replaceChildren(docFragment);
    
    // Hide loading state and show wrapper
    const loadingElement = document.querySelector('.props-loading');
    const wrapperElement = document.querySelector('.props-wrapper');
    if (loadingElement) {
        loadingElement.classList.add('hidden');
    }
    if (wrapperElement) {
        wrapperElement.style.display = '';
    }
    
    // Set loaded attribute and remove loading attribute
    const displayElement = document.querySelector('#display-props');
    if (displayElement) {
        displayElement.setAttribute('loaded-props', '');
        displayElement.removeAttribute('loading-props');
    }
    
    // Apply the current active filter after loading props
    const activeFilterButton = document.querySelector('.props-filter-controls .filter-button.active');
    if (activeFilterButton) {
        const activeFilter = activeFilterButton.dataset.filter;
        applyPropFilter(activeFilter);
    }
}

// Function to handle active user avatars, worlds or props failing to load
export function handleUserContentFailed(contentType) {
    log(`[On] Active User Content Failed for ${contentType}`);

    // Hide loading state and show wrapper
    const loadingElement = document.querySelector(`.${contentType}-loading`);
    const wrapperElement = document.querySelector(`.${contentType}-wrapper`);
    if (loadingElement) {
        loadingElement.classList.add('hidden');
    }
    if (wrapperElement) {
        wrapperElement.style.display = '';
    }

    // Remove loading attribute
    const displayElement = document.querySelector(`#display-${contentType}`);
    if (displayElement) {
        displayElement.removeAttribute(`loading-${contentType}`);
    }
}

// Function to initialize props page when navigating to it
export function initializePropsPage() {
    const filterInput = document.querySelector('#props-filter');
    if (filterInput) {
        filterInput.value = '';
    }
    
    // Remove filtered class from all props
    document.querySelectorAll('.props-wrapper--props-node').forEach((e) => {
        e.classList.remove('filtered-item');
        e.style.display = '';
    });
    
    // Only hide loading state and show wrapper if content has been loaded before
    const displayElement = document.querySelector('#display-props');
    if (displayElement && displayElement.hasAttribute('loaded-props') && !displayElement.hasAttribute('loading-props')) {
        const loadingElement = document.querySelector('.props-loading');
        const wrapperElement = document.querySelector('.props-wrapper');
        if (loadingElement) {
            loadingElement.classList.add('hidden');
        }
        if (wrapperElement && wrapperElement.children.length > 0) {
            wrapperElement.style.display = '';
        }
    }
    
    // Load prop categories and reset filter controls
    loadPropCategories().then(() => {
        // Reset to "My Props" filter after categories are loaded
        const myPropsButton = document.querySelector('.props-filter-controls .filter-button[data-filter="propmine"]');
        if (myPropsButton) {
            handlePropFilterClick('propmine', myPropsButton);
        }
    });
    
    // Make sure all prop cards are visible initially
    document.querySelectorAll('.props-wrapper--props-node').forEach(card => {
        card.style.display = '';
        card.classList.remove('filtered-item');
    });
    
    // Scroll to top of props page
    const propsWrapper = document.querySelector('.props-wrapper');
    if (propsWrapper) {
        propsWrapper.scrollTo({ top: 0, behavior: 'smooth' });
    }
}

// Function to setup props text filter event listener
export function setupPropsTextFilter() {
    const propsFilter = document.querySelector('#props-filter');
    if (propsFilter) {
        propsFilter.addEventListener('input', (event) => {
            const activeButtonFilter = document.querySelector('.props-filter-controls .filter-button.active')?.dataset.filter || 'propmine';
            
            // Use the applyPropFilter function
            applyPropFilter(activeButtonFilter);
        });
    }
}

// ===========
// RESET UTILITY FOR USER SWITCHING
// ===========

// Reset all user content caching when switching users
// This clears cached data and resets page loading states
export function resetUserContentCache() {
    log('Resetting user content cache for user switch');
    
    // Clear all cached data objects
    Object.keys(friendsData).forEach(key => delete friendsData[key]);
    Object.keys(avatarsData).forEach(key => delete avatarsData[key]);
    Object.keys(worldsData).forEach(key => delete worldsData[key]);
    Object.keys(propsData).forEach(key => delete propsData[key]);
    
    // Clear friend image cache
    clearImageCache();
    
    // Clear friend categories
    friendCategories = [];
    avatarCategories = [];
    worldCategories = [];
    propCategories = [];
    
    // Clear all DOM content
    const friendsListNode = document.querySelector('.friends-wrapper');
    if (friendsListNode) friendsListNode.replaceChildren();
    
    const avatarsWrapper = document.querySelector('.avatars-wrapper');
    if (avatarsWrapper) avatarsWrapper.replaceChildren();
    
    const worldsWrapper = document.querySelector('.worlds-wrapper');
    if (worldsWrapper) worldsWrapper.replaceChildren();
    
    const propsWrapper = document.querySelector('.props-wrapper');
    if (propsWrapper) propsWrapper.replaceChildren();
    
    const friendsBarNode = document.querySelector('.friends-sidebar-container');
    if (friendsBarNode) friendsBarNode.replaceChildren();
    
    // Reset page loading attributes to force reload
    const displayAvatars = document.querySelector('#display-avatars');
    if (displayAvatars) displayAvatars.removeAttribute('loaded-avatars');
    
    const displayWorlds = document.querySelector('#display-worlds');
    if (displayWorlds) displayWorlds.removeAttribute('loaded-worlds');
    
    const displayProps = document.querySelector('#display-props');
    if (displayProps) displayProps.removeAttribute('loaded-props');
    
    // Reset filter states
    const friendsFilter = document.querySelector('.friends-filter');
    if (friendsFilter) friendsFilter.value = '';
    
    const avatarsFilter = document.querySelector('#avatars-filter');
    if (avatarsFilter) avatarsFilter.value = '';
    
    const worldsFilter = document.querySelector('#worlds-filter');
    if (worldsFilter) worldsFilter.value = '';
    
    const propsFilter = document.querySelector('#props-filter');
    if (propsFilter) propsFilter.value = '';
    
    // Reset filter button states to default "All"/"My" buttons
    const friendsFilterButtons = document.querySelectorAll('.friends-filter-controls .filter-button');
    friendsFilterButtons.forEach(btn => btn.classList.remove('active'));
    const friendsAllButton = document.querySelector('.friends-filter-controls .filter-button[data-filter="all"]');
    if (friendsAllButton) friendsAllButton.classList.add('active');
    
    const avatarsFilterButtons = document.querySelectorAll('.avatars-filter-controls .filter-button');
    avatarsFilterButtons.forEach(btn => btn.classList.remove('active'));
    const avatarsMyButton = document.querySelector('.avatars-filter-controls .filter-button[data-filter="avtrmine"]');
    if (avatarsMyButton) avatarsMyButton.classList.add('active');
    
    const worldsFilterButtons = document.querySelectorAll('.worlds-filter-controls .filter-button');
    worldsFilterButtons.forEach(btn => btn.classList.remove('active'));
    const worldsMyButton = document.querySelector('.worlds-filter-controls .filter-button[data-filter="wrldmine"]');
    if (worldsMyButton) worldsMyButton.classList.add('active');
    
    const propsFilterButtons = document.querySelectorAll('.props-filter-controls .filter-button');
    propsFilterButtons.forEach(btn => btn.classList.remove('active'));
    const propsMyButton = document.querySelector('.props-filter-controls .filter-button[data-filter="propmine"]');
    if (propsMyButton) propsMyButton.classList.add('active');
    
    log('User content cache reset complete');
}

// ===========
// REFRESH UTILITY FOR FAVORITES
// ===========

// Trigger content refresh after favorites are updated
// entityType - The type of entity (user, avatar, prop, world)
// entityId - The ID of the entity (not used currently, but may be useful for future)
export function refreshContentAfterFavoritesUpdate(entityType, entityId) {
    log(`Triggering content refresh for ${entityType} after favorites update`);
    
    switch (entityType) {
        case 'avatar':
            // Trigger avatar refresh
            window.API.refreshGetActiveUserAvatars();
            break;
        case 'prop':
            // Trigger props refresh
            window.API.refreshGetActiveUserProps();
            break;
        case 'world':
            // Trigger worlds refresh
            window.API.refreshGetActiveUserWorlds();
            break;
        case 'user':
            // For friends, we would refresh friends, but friends categories 
            // are usually handled differently and don't need immediate refresh
            // as they're more about organization than filtering
            log('Friend categories updated - no automatic refresh needed');
            break;
        default:
            log(`Unknown entity type for refresh: ${entityType}`);
    }
}

// Force reload a specific content page by clearing its loaded attribute
// pageType - The page type ('avatars', 'worlds', 'props')
export function forceReloadContentPage(pageType) {
    log(`Forcing reload for ${pageType} page`);
    
    const displayElement = document.querySelector(`#display-${pageType}`);
    if (displayElement) {
        displayElement.removeAttribute(`loaded-${pageType}`);
        log(`Removed loaded-${pageType} attribute`);
    }
}
