import { createRouter, createWebHashHistory } from 'vue-router';
import { isLoggedIn } from './auth';
import DeckView from './views/DeckView.vue';
import LoginView from './views/LoginView.vue';
import StudyLoadView from './views/StudyLoadView.vue';

/*
 * The deck list, study and login screens are in the main bundle; every other screen is its own chunk,
 * fetched the first time it opens (the service worker precaches all chunks, so they still open offline).
 */
const AllResultsView = () => import('./views/AllResultsView.vue');
const NewPaperView = () => import('./views/NewPaperView.vue');
const ResultsView = () => import('./views/ResultsView.vue');
const SettingsView = () => import('./views/SettingsView.vue');
const StatsView = () => import('./views/StatsView.vue');
const TestHistoryView = () => import('./views/TestHistoryView.vue');
const TestView = () => import('./views/TestView.vue');
const UserFormView = () => import('./views/UserFormView.vue');
const UsersView = () => import('./views/UsersView.vue');

/*
 * Hash history so GitHub Pages needs no server rewrite rules. Everything except /login needs a login.
 */
export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/login', name: 'login', component: LoginView },
    { path: '/', name: 'decks', component: DeckView },
    { path: '/study', name: 'study', component: StudyLoadView },
    { path: '/test', name: 'test', component: TestView },
    { path: '/tests', name: 'tests', component: TestHistoryView },
    { path: '/tests/new', name: 'tests-new', component: NewPaperView },
    { path: '/tests/access', redirect: '/users' }, // the old direct link: user access lives on the Users screen now
    { path: '/tests/results', name: 'tests-all-results', component: AllResultsView },
    { path: '/tests/results/:id', name: 'tests-results', component: ResultsView },
    { path: '/papers', redirect: '/tests' }, // the old list of assigned tests, now part of the Tests screen
    { path: '/manage', redirect: '/tests' },
    { path: '/results', redirect: '/tests' },
    { path: '/stats', name: 'stats', component: StatsView },
    { path: '/settings', name: 'settings', component: SettingsView },
    { path: '/users', name: 'users', component: UsersView },
    { path: '/users/voice', redirect: '/users' }, // the voice editor is inline on the Users screen now
    { path: '/users/new', name: 'users-new', component: UserFormView }, // before /users/:user
    { path: '/users/:user', name: 'users-edit', component: UserFormView },
    { path: '/:rest(.*)*', redirect: '/' }
  ]
});

/*
 * After a deploy an open page may still ask for a chunk of the old build, which is gone: reload once to the
 * new build at the route it was going to (a flag in sessionStorage stops a reload loop).
 */
const RELOAD_KEY = 'flashmobile.chunkReload';
router.onError((err, to) => {
  const msg = String((err as Error)?.message ?? err);
  if (!/dynamically imported module|Importing a module script failed|Unable to preload CSS|error loading/i.test(msg)) return;
  if (!navigator.onLine || sessionStorage.getItem(RELOAD_KEY)) return; // offline: a reload could lose the page
  sessionStorage.setItem(RELOAD_KEY, '1');
  window.location.hash = to.fullPath;
  window.location.reload();
});
router.afterEach(() => sessionStorage.removeItem(RELOAD_KEY));

router.beforeEach((to) => {
  if (to.name === 'login') return isLoggedIn() ? { path: '/' } : true;
  return isLoggedIn() ? true : { name: 'login' };
});
