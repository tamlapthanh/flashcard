<script setup lang="ts">
import { computed, onMounted, onUnmounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useTheme } from 'vuetify';
import { flushResults, flushTests, loadMe, loadServerInfo, me } from './api';
import { auth, clearSession, loginRequired } from './auth';
import Hanko from './components/Hanko.vue';
import ScreenLoadError from './components/ScreenLoadError.vue';
import { t } from './i18n';
import { failedScreen } from './lib/chunkReload';
import { settings } from './settings';
import { menuOpen } from './store';

const theme = useTheme();
watch(() => settings.theme, (name) => (theme.global.name.value = name), { immediate: true });

/* The login / sign-up screen is the front door: use the default look, not the theme of the last signed-in user. The
   person's own theme comes back from loadSettingsForCurrentUser() when they sign in. */
if (loginRequired && !auth.token) settings.theme = 'light';

const route = useRoute();
const router = useRouter();

type NavItem = { path: string; title: string; glyph: string; color?: string; bg?: string; testid?: string };

const items = computed<NavItem[]>(() => {
  const list: NavItem[] = [
    { path: '/', title: t('nav.decks'), glyph: '札', color: 'success' },
    { path: '/study', title: t('nav.study'), glyph: '学', color: 'info' },
    { path: '/tests', title: t('nav.tests'), glyph: '試', color: 'error' }, // one screen: being taken, assigned, finished
    { path: '/stats', title: t('nav.stats'), glyph: '績', bg: '#00897b', testid: 'nav-stats' },
    { path: '/settings', title: t('nav.settings'), glyph: '設', color: 'warning' }
  ];
  // Admin-only, and only when the server has a user store (D1 or the local memory one).
  if (me.ready && me.admin && me.manageUsers) list.splice(4, 0, { path: '/users', title: t('nav.users'), glyph: '人', bg: '#8e4ec6', testid: 'nav-users' });
  return list;
});
const current = computed(() => items.value.find((i) => (i.path === '/' ? route.path === '/' : route.path.startsWith(i.path)))?.path ?? '/');

/* Signing out (or a session the server no longer accepts) always lands on the login screen. */
function logout(): void {
  menuOpen.value = false;
  clearSession();
}
watch(
  () => auth.token,
  (token) => {
    if (!token) {
      if (loginRequired) settings.theme = 'light'; // the sign-in / sign-up screen keeps the default look
      if (loginRequired && route.name !== 'login') void router.replace('/login');
    }
    void loadMe(); // signed in (or out): who is an admin changes with the user
  }
);

function go(path: string): void {
  menuOpen.value = false;
  failedScreen.value = null; // also when the screen asked for is the one that was open before the failure
  if (route.path !== path || !route.matched.length) void router.push(path); // nothing matched yet: the first screen failed to load, and the path still reads "/"
}

// Results that could not be sent (server asleep, no signal) are retried whenever the app comes back.
const retry = (): void => {
  void flushResults();
  void flushTests();
};
onMounted(() => {
  retry();
  void loadServerInfo();
  void loadMe();
  window.addEventListener('online', retry);
  document.addEventListener('visibilitychange', retry);
});
onUnmounted(() => {
  window.removeEventListener('online', retry);
  document.removeEventListener('visibilitychange', retry);
});
</script>

<template>
  <v-app>
    <v-navigation-drawer v-model="menuOpen" temporary width="280">
      <div class="drawer-head pa-5">
        <Hanko char="字" :size="52" />
        <div class="text-h6 mt-3 brand">単語帳</div>
        <div class="text-caption">{{ t('app.tagline') }}</div>
      </div>
      <v-list nav class="pa-2">
        <v-list-item
          v-for="i in items"
          :key="i.path"
          :title="i.title"
          :active="current === i.path"
          color="primary"
          rounded="lg"
          :data-testid="i.testid"
          @click="go(i.path)"
        >
          <template #prepend><div class="nav-tile" :style="{ background: i.bg ?? `rgb(var(--v-theme-${i.color}))` }" aria-hidden="true">{{ i.glyph }}</div></template>
        </v-list-item>
      </v-list>
      <template v-if="loginRequired && auth.user" #append>
        <div class="px-4 pt-2 text-caption text-medium-emphasis"><v-icon icon="mdi-account-circle-outline" size="14" /> {{ t('nav.signedIn', { user: auth.user }) }}</div>
        <v-list nav class="pa-2">
          <v-list-item :title="t('nav.logout')" prepend-icon="mdi-logout" rounded="lg" @click="logout" />
        </v-list>
      </template>
    </v-navigation-drawer>

    <v-main>
      <ScreenLoadError v-if="failedScreen !== null" />
      <router-view v-else />
    </v-main>
  </v-app>
</template>

<style scoped>
.drawer-head {
  background: var(--forest);
  color: #fff;
}
.v-theme--dark .drawer-head {
  background: #1c3532; /* a dark teal panel: --forest is a text colour (mint) in this theme */
}
.brand {
  font-family: var(--font-jp);
  letter-spacing: 0.1em;
}
.nav-tile {
  width: 36px;
  height: 36px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-family: var(--font-jp);
  font-size: 1.2rem;
  margin-right: 14px;
}
</style>
