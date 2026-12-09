import { createStore } from 'vuex';
import { hasMapCoordinates } from './utils/geography.mjs'
import { projectCurrentStage } from './utils/entryCurrentStage.js'

const store = createStore({
    state: {
        micronations: [],
        micronationsLoaded: false,
        physicalMicronations: [],
        contests: [],
        organizations: [],
        organizationsLoaded: false,
        users: [],
        usersLoaded: false,
        usersLoadedIds: [],
        usersLoading: false,
        userEmailsLoadedIds: [],
        authReady: false,
        user: { emailVerified: false },
    },
    getters: {
        micronations(state) {
            return state.micronations;
        },
        micronationsLoaded(state) {
            return state.micronationsLoaded;
        },
        physicalMicronations(state) {
            return state.physicalMicronations;
        },
        contests(state) {
            return state.contests;
        },
        organizations(state) {
            return state.organizations;
        },
        organizationsLoaded(state) {
            return state.organizationsLoaded;
        },
        user(state) {
            return state.user;
        },
        authReady(state) {
            return state.authReady;
        },
        users(state) {
            return state.users || [];
        },
    },
    mutations: {
        SET_MICRONATIONS(state, value) {
            state.micronations = value;
        },
        SET_MICRONATIONS_LOADED(state) {
            state.micronationsLoaded = true;
        },
        SET_CONTESTS(state, value) {
            state.contests = value;
        },
        SET_PHYSICAL_MICRONATIONS(state, value) {
            state.physicalMicronations = value;
        },
        SET_ORGANIZATIONS(state, value) {
            state.organizations = value;
        },
        SET_ORGANIZATIONS_LOADED(state) {
            state.organizationsLoaded = true;
        },
        SET_USER(state, value) {
            const nextUser = value || { emailVerified: false };
            if ((state.user?.uid || null) !== (nextUser.uid || null)) {
                state.users = state.users.map(({ email, ...user }) => user);
                state.userEmailsLoadedIds = [];
            }
            state.user = nextUser;
        },
        SET_AUTH_READY(state, value) {
            state.authReady = value === true;
        },
        SET_USERS(state, value) {
            const byId = new Map(state.users.map((user) => [user.id, user]));
            for (const user of value) byId.set(user.id, { ...byId.get(user.id), ...user });
            state.users = [...byId.values()];
        },
        SET_USERS_LOADED(state) {
            state.usersLoaded = true;
        },
        SET_USERS_LOADED_IDS(state, value) {
            state.usersLoadedIds = [...new Set([...state.usersLoadedIds, ...value])];
        },
        SET_USERS_LOADING(state, value) {
            state.usersLoading = value;
        },
        SET_USER_EMAILS_LOADED_IDS(state, value) {
            state.userEmailsLoadedIds = [...new Set([...state.userEmailsLoadedIds, ...value])];
        },
    },
    actions: {
        async getMicronations(context) {
            try {
                const response = await fetch('/micronations.json');
                const data = await response.json();
                let micronationsList = [];
                let physicalMicronationsList = [];
                const relatedEntries = [
                    ...data,
                    ...data.flatMap(item => Array.isArray(item.historicalProject?.entries) ? item.historicalProject.entries : [])
                ];

                data.forEach((item) => {
                    const projected = projectCurrentStage(item, relatedEntries);
                    micronationsList.push({ pageDisplay: false, searchDisplay: true, filterDisplay: true, ...projected });

                    if (projected.location && hasMapCoordinates(projected.location.latitude, projected.location.longitude)) {
                        physicalMicronationsList.push({ pageDisplay: false, searchDisplay: true, filterDisplay: true, ...projected });
                    }
                });

                context.commit('SET_MICRONATIONS', micronationsList);
                context.commit('SET_PHYSICAL_MICRONATIONS', physicalMicronationsList);
            } catch (error) {
                console.error('Error fetching micronations:', error);
            } finally {
                context.commit('SET_MICRONATIONS_LOADED');
            }
        },
        async getOrganizations(context) {
            try {
                const response = await fetch('/organizations.json');
                const data = await response.json();
                let organizationsList = [];
                const relatedEntries = [
                    ...data,
                    ...data.flatMap(item => Array.isArray(item.historicalProject?.entries) ? item.historicalProject.entries : [])
                ];

                data.forEach((item) => {
                    organizationsList.push({ pageDisplay: false, searchDisplay: true, filterDisplay: true, ...projectCurrentStage(item, relatedEntries) });
                });

                context.commit('SET_ORGANIZATIONS', organizationsList);
            } catch (error) {
                console.error('Error fetching organizations:', error);
            } finally {
                context.commit('SET_ORGANIZATIONS_LOADED');
            }
        },
        async getContests(context) {
            const [{ collection, query, getDocs }, { db }] = await Promise.all([
                import('firebase/firestore'),
                import('./firebase/firestore.js')
            ]);
            const q = query(collection(db, "contests"));
            let contestsList = [];

            const querySnapshot = await getDocs(q);
            querySnapshot.forEach((doc) => {
                contestsList.push({ id: doc.id, ...doc.data() });
            });

            context.commit('SET_CONTESTS', contestsList);
        },
        async getUsers(context, payload = []) {
            const requestedIds = Array.isArray(payload) ? payload : payload.ids || [];
            const includePrivate = !Array.isArray(payload) && payload.includePrivate === true;
            const ids = [...new Set(requestedIds.filter((uid) => typeof uid === 'string' && uid))];

            if (!ids.length && includePrivate) return context.state.users;

            if (!ids.length) {
                if (!context.state.usersLoaded) {
                    if (usersLoadPromise) {
                        await usersLoadPromise;
                    } else {
                        context.commit('SET_USERS_LOADING', true);
                        usersLoadPromise = (async () => {
                            const [{ collection, getDocs }, { db }] = await Promise.all([
                                import('firebase/firestore'),
                                import('./firebase/firestore.js')
                            ]);
                            const snapshot = await getDocs(collection(db, 'users'));
                            const users = snapshot.docs.map((userDoc) => ({
                                id: userDoc.id,
                                displayName: userDoc.data().displayName || '',
                                photoURL: userDoc.data().photoURL || '',
                                createdAt: userDoc.data().createdAt || '',
                                isModerator: userDoc.data().isModerator === true
                            }));
                            context.commit('SET_USERS', users);
                            context.commit('SET_USERS_LOADED_IDS', users.map((user) => user.id));
                            context.commit('SET_USERS_LOADED');
                        })();

                        try {
                            await usersLoadPromise;
                        } finally {
                            usersLoadPromise = null;
                            context.commit('SET_USERS_LOADING', false);
                        }
                    }
                }
            } else if (!context.state.usersLoaded) {
                if (usersLoadPromise) {
                    try {
                        await usersLoadPromise;
                    } catch {
                        // A failed all-user load should not prevent an individual profile retry.
                    }
                }
                if (!context.state.usersLoaded) {
                    const loadedIds = new Set(context.state.usersLoadedIds);
                    const cachedIds = new Set(context.state.users.map((user) => user.id));
                    const alreadyCached = ids.filter((uid) => cachedIds.has(uid));
                    if (alreadyCached.length) context.commit('SET_USERS_LOADED_IDS', alreadyCached);
                    const missingIds = ids.filter((uid) => !loadedIds.has(uid) && !cachedIds.has(uid));
                    if (missingIds.length) {
                        const [{ doc, getDoc }, { db }] = await Promise.all([
                            import('firebase/firestore'),
                            import('./firebase/firestore.js')
                        ]);
                        const reads = missingIds.map((uid) => loadUserProfile('users', uid, async () => {
                            const snapshot = await getDoc(doc(db, 'users', uid));
                            return snapshot.exists()
                                ? {
                                    id: snapshot.id,
                                    displayName: snapshot.data().displayName || '',
                                    photoURL: snapshot.data().photoURL || '',
                                    createdAt: snapshot.data().createdAt || '',
                                    isModerator: snapshot.data().isModerator === true
                                }
                                : null;
                        }));
                        const users = await Promise.all(reads);
                        context.commit('SET_USERS', users.filter(Boolean));
                        context.commit('SET_USERS_LOADED_IDS', missingIds);
                    }
                }
            }

            if (includePrivate && ids.length) {
                const loadedEmailIds = new Set(context.state.userEmailsLoadedIds);
                const missingEmailIds = ids.filter((uid) => !loadedEmailIds.has(uid));
                if (missingEmailIds.length) {
                    const [{ doc, getDoc }, { db }] = await Promise.all([
                        import('firebase/firestore'),
                        import('./firebase/firestore.js')
                    ]);
                    const reads = missingEmailIds.map((uid) => loadUserProfile('usersPrivate', uid, async () => {
                        const snapshot = await getDoc(doc(db, 'usersPrivate', uid));
                        return snapshot.exists()
                            ? { id: snapshot.id, email: snapshot.data().email || '' }
                            : null;
                    }));
                    const privateProfiles = await Promise.all(reads);
                    context.commit('SET_USERS', privateProfiles.filter(Boolean));
                    context.commit('SET_USER_EMAILS_LOADED_IDS', missingEmailIds);
                }
            }

            return context.state.users;
        },
    }
});

let usersLoadPromise = null;
const userProfileLoadPromises = new Map();

function loadUserProfile(collectionName, uid, loader) {
    const key = `${collectionName}/${uid}`;
    if (!userProfileLoadPromises.has(key)) {
        const promise = loader().finally(() => userProfileLoadPromises.delete(key));
        userProfileLoadPromises.set(key, promise);
    }
    return userProfileLoadPromises.get(key);
}

// export the store
export default store;
