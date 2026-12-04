<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api, ApiError } from '../api';
import Hanko from '../components/Hanko.vue';
import { t } from '../i18n';
import { settings } from '../settings';
import { setLoginLanguage } from '../settingsSync';

type Mode = 'login' | 'signup';

const router = useRouter();
const mode = ref<Mode>('login');
const username = ref('');
const password = ref('');
const showPassword = ref(false);
const busy = ref(false);
const waking = ref(false); // a sleeping free server needs a while to answer
const error = ref('');
const languageChosen = ref(false); // only a flag the person actually picked overrides their saved language
let wakeTimer: ReturnType<typeof setTimeout> | undefined;

const isSignup = computed(() => mode.value === 'signup');
/** The login name never takes a space; show it right under the field as soon as one is typed. */
const nameError = computed(() => (/\s/.test(username.value) ? t('users.nameNoSpace') : ''));
const canSubmit = computed(() => username.value.trim() !== '' && password.value !== '' && !nameError.value);

function messageFor(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 401) return t('login.wrong');
    if (e.status === 403) return isSignup.value ? t('login.unavailable') : t('login.locked');
    if (e.status === 404) return t('login.unavailable');
    if (e.status === 409) return t('login.taken');
    if (e.status === 429) return t('login.tooMany');
    if (e.status === 400) return t('login.badSignup');
  }
  return e instanceof Error ? e.message : t('err.conn');
}

async function submit(): Promise<void> {
  if (busy.value || !canSubmit.value) return;
  busy.value = true;
  error.value = '';
  wakeTimer = setTimeout(() => (waking.value = true), 4000);
  // The language picked here wins over the account's saved one, as soon as its settings have been pulled.
  setLoginLanguage(languageChosen.value ? settings.language : null);
  try {
    const name = username.value.trim();
    if (isSignup.value) await api.register(name, password.value);
    else await api.login(name, password.value);
    await router.replace('/');
  } catch (e) {
    setLoginLanguage(null);
    error.value = messageFor(e);
  } finally {
    clearTimeout(wakeTimer);
    waking.value = false;
    busy.value = false;
  }
}

function switchMode(): void {
  mode.value = isSignup.value ? 'login' : 'signup';
  password.value = '';
  error.value = '';
}

onUnmounted(() => clearTimeout(wakeTimer));
</script>

<template>
  <v-container class="login">
    <div class="brand text-center">
      <Hanko char="字" :size="72" />
      <div class="text-h5 mt-4 title">単語帳</div>
      <div class="text-caption text-medium-emphasis">{{ t('app.tagline') }}</div>
      <div class="langrow">
        <v-btn-toggle v-model="settings.language" mandatory density="compact" variant="text" divided color="info" @update:model-value="languageChosen = true">
          <v-btn value="vi" icon size="small" class="langbtn" aria-label="Tiếng Việt" title="Tiếng Việt">
            <svg class="flag" viewBox="0 0 30 20" aria-hidden="true" focusable="false">
              <rect width="30" height="20" fill="#da251d" />
              <path d="M15 4.2l1.7 5.2h5.5l-4.4 3.2 1.7 5.2L15 14.6l-4.5 3.2 1.7-5.2-4.4-3.2h5.5z" fill="#ff0" />
            </svg>
          </v-btn>
          <v-btn value="en" icon size="small" class="langbtn" aria-label="English" title="English">
            <svg class="flag" viewBox="0 0 60 40" aria-hidden="true" focusable="false">
              <rect width="60" height="40" fill="#012169" />
              <path d="M0 0L60 40M60 0L0 40" stroke="#fff" stroke-width="8" />
              <path d="M0 0L60 40M60 0L0 40" stroke="#c8102e" stroke-width="4" />
              <path d="M30 0V40M0 20H60" stroke="#fff" stroke-width="12" />
              <path d="M30 0V40M0 20H60" stroke="#c8102e" stroke-width="6" />
            </svg>
          </v-btn>
        </v-btn-toggle>
      </div>
    </div>

    <form class="paper-card pa-5 mt-6" @submit.prevent="submit">
      <div class="section-title mb-4">
        <span class="glyph">入</span>{{ isSignup ? t('login.signupTitle') : t('login.title') }}
      </div>

      <v-text-field
        v-model="username"
        :label="t('login.user')"
        prepend-inner-icon="mdi-account-outline"
        autocomplete="username"
        autocapitalize="none"
        autocorrect="off"
        spellcheck="false"
        variant="outlined"
        density="comfortable"
        :disabled="busy"
        :error-messages="nameError"
        :hide-details="!nameError"
        class="mb-3"
      />
      <v-text-field
        v-model="password"
        :label="t('login.password')"
        prepend-inner-icon="mdi-lock-outline"
        :type="showPassword ? 'text' : 'password'"
        :append-inner-icon="showPassword ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
        :autocomplete="isSignup ? 'new-password' : 'current-password'"
        variant="outlined"
        density="comfortable"
        :disabled="busy"
        hide-details
        @click:append-inner="showPassword = !showPassword"
      />
      <div v-if="isSignup" class="text-caption text-medium-emphasis mt-2">{{ t('login.passwordHint') }}</div>

      <div v-if="error" class="text-body-2 text-error mt-3" role="alert"><v-icon icon="mdi-alert-circle-outline" size="16" /> {{ error }}</div>
      <div v-else-if="waking" class="text-caption text-medium-emphasis mt-3"><v-icon icon="mdi-power-sleep" size="14" /> {{ t('login.waking') }}</div>

      <v-btn
        type="submit"
        block
        color="primary"
        size="large"
        :prepend-icon="isSignup ? 'mdi-account-plus-outline' : 'mdi-login'"
        class="mt-5"
        :loading="busy"
        :disabled="!canSubmit"
        :data-tip="isSignup ? t('login.create') : t('login.submit')"
        data-testid="login-submit"
      >
        {{ isSignup ? t('login.create') : t('login.submit') }}
      </v-btn>

      <v-btn
        variant="tonal"
        color="info"
        block
        class="switchbtn mt-2"
        :prepend-icon="isSignup ? 'mdi-arrow-left' : 'mdi-account-plus-outline'"
        :disabled="busy"
        data-testid="login-switch"
        @click="switchMode"
      >
        {{ isSignup ? t('login.back') : t('login.signup') }}
      </v-btn>
    </form>
  </v-container>
</template>

<style scoped>
.login {
  max-width: 420px;
  padding-top: 8vh;
}
.title {
  font-family: var(--font-jp);
  letter-spacing: 0.1em;
}
.switchbtn {
  text-transform: none;
}
.langrow {
  display: flex;
  justify-content: center;
  margin-top: 10px;
}
.langbtn {
  min-width: 42px;
}
.flag {
  display: block;
  width: 22px;
  height: 15px;
  border-radius: 2px;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.12);
}
</style>
