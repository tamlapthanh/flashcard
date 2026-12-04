<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, ApiError, me } from '../api';
import ConfirmDialog from '../components/ConfirmDialog.vue';
import TopBar from '../components/TopBar.vue';
import { t } from '../i18n';
import { describeLastLogin } from '../lib/lastLogin';
import { cleanNewUserName, validPassword, validUserName } from '../lib/users';
import { settings } from '../settings';
import type { ManagedUser, UserPatch } from '../types';

/*
 * Admin: create (/users/new) or edit (/users/:user) a normal login user. One password field (no confirmation, as the
 * reference), and on the edit page side cards for the lock, the access screen and the delete. Deleting removes the login
 * only: the learning data and permissions stay.
 */
const route = useRoute();
const router = useRouter();
const isCreate = computed(() => route.name === 'users-new');

const user = ref<ManagedUser | null>(null);
const loading = ref(false);
const failed = ref(false);
const notFound = ref(false);

const form = reactive({ name: '', password: '', showPassword: false });
const saving = ref(false);
const error = ref('');
/** A space anywhere in the login name is refused (the server would refuse the name too). */
const nameError = computed(() => (/\s/.test(form.name) ? t('users.nameNoSpace') : ''));
const ask = reactive({ kind: '' as '' | 'lock' | 'unlock' | 'delete' });

const locale = computed(() => (settings.language === 'vi' ? 'vi-VN' : 'en-US'));
const lastLogin = computed(() => {
  const iso = user.value?.lastLoginAt ?? null;
  const info = describeLastLogin(iso, new Date(), locale.value);
  if (info.kind === 'never') return t('users.neverLoggedIn');
  if (info.kind === 'today') return t('users.lastLoginToday', { time: info.time });
  if (info.kind === 'yesterday') return t('users.lastLoginYesterday', { time: info.time });
  if (info.kind === 'days') return t('users.lastLoginDays', { n: info.days });
  return info.date;
});

const nameChanged = computed(() => !isCreate.value && cleanNewUserName(form.name) !== '' && cleanNewUserName(form.name) !== user.value?.user);

async function load(): Promise<void> {
  if (isCreate.value) {
    form.name = '';
    form.password = '';
    return;
  }
  loading.value = true;
  failed.value = false;
  notFound.value = false;
  try {
    const list = await api.users();
    const found = list.users.find((u) => u.user === route.params.user);
    if (!found) {
      notFound.value = true;
      return;
    }
    user.value = found;
    form.name = found.user;
    form.password = '';
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}

watch(
  () => [me.ready, route.name, route.params.user] as const,
  () => {
    if (me.ready && me.admin && me.manageUsers) void load();
  },
  { immediate: true }
);

function messageFor(e: unknown): string {
  if (e instanceof ApiError && e.status === 409) return t('users.exists');
  if (e instanceof ApiError && e.status === 404) return t('users.missing');
  if (e instanceof ApiError && e.status === 400) return t('users.invalid');
  return t('users.fail');
}

function validationError(): string {
  if (!validUserName(form.name)) return t('users.badName');
  if (isCreate.value) return validPassword(form.password) ? '' : t('users.badPassword');
  if (form.password !== '' && !validPassword(form.password)) return t('users.badPassword');
  if (cleanNewUserName(form.name) === user.value?.user && form.password === '') return t('users.nothing');
  return '';
}

async function submit(): Promise<void> {
  if (saving.value) return;
  const invalid = validationError();
  if (invalid) {
    error.value = invalid;
    return;
  }
  error.value = '';
  saving.value = true;
  try {
    const name = cleanNewUserName(form.name);
    if (isCreate.value) {
      await api.createUser(name, form.password);
      await router.replace({ path: '/users', query: { saved: name } });
      return;
    }
    const patch: UserPatch = {};
    if (name !== user.value?.user) patch.user = name;
    if (form.password !== '') patch.password = form.password;
    const changed = await api.updateUser(user.value!.user, patch);
    await router.replace({ path: '/users', query: { saved: changed.user } });
  } catch (e) {
    error.value = messageFor(e);
  } finally {
    saving.value = false;
  }
}

const askTitle = computed(() => {
  if (ask.kind === 'delete') return t('users.deleteTitle', { user: user.value?.user ?? '' });
  if (ask.kind === 'lock') return t('users.lockTitle', { user: user.value?.user ?? '' });
  return t('users.unlockTitle', { user: user.value?.user ?? '' });
});
const askMessage = computed(() => {
  if (ask.kind === 'delete') return t('users.deleteAsk');
  if (ask.kind === 'lock') return t('users.lockAsk');
  return t('users.unlockAsk');
});
const askConfirm = computed(() => (ask.kind === 'delete' ? t('users.delete') : ask.kind === 'lock' ? t('users.lock') : t('users.unlock')));

async function runConfirm(): Promise<void> {
  const kind = ask.kind;
  ask.kind = '';
  if (!user.value || !kind) return;
  saving.value = true;
  error.value = '';
  try {
    if (kind === 'delete') {
      await api.deleteUser(user.value.user);
      await router.replace({ path: '/users', query: { deleted: '1' } });
      return;
    }
    const changed = await api.updateUser(user.value.user, { locked: kind === 'lock' });
    user.value = { ...user.value, locked: changed.locked };
  } catch (e) {
    error.value = messageFor(e);
  } finally {
    saving.value = false;
  }
}

function manageAccess(): void {
  if (user.value) void router.push({ path: '/users', query: { access: user.value.user } });
}
</script>

<template>
  <TopBar :title="isCreate ? t('users.newTitle') : t('users.editPageTitle')" />
  <v-container fluid class="formpage">
    <v-alert v-if="me.ready && !me.admin" type="info" variant="tonal" density="compact" icon="mdi-lock-outline">
      {{ t('results.adminOnly') }}
    </v-alert>
    <v-alert v-else-if="me.ready && !me.manageUsers" type="info" variant="tonal" density="compact" icon="mdi-account-off-outline">
      {{ t('users.unavailable') }}
    </v-alert>

    <template v-else-if="me.ready">
      <v-btn variant="text" prepend-icon="mdi-chevron-left" class="backlink" data-testid="user-back" @click="router.push('/users')">
        {{ t('users.backToList') }}
      </v-btn>

      <div class="headblock">
        <h1 class="ftitle">{{ isCreate ? t('users.newTitle') : t('users.editPageTitle') }}</h1>
        <p class="fsub">{{ isCreate ? t('users.newSub') : t('users.editSub') }}</p>
      </div>

      <v-progress-linear v-if="loading" indeterminate color="primary" />
      <v-alert v-if="failed" type="error" variant="tonal" icon="mdi-alert-circle-outline">
        {{ t('users.loadFail') }}
        <template #append><v-btn variant="tonal" size="small" @click="load">{{ t('deck.retry') }}</v-btn></template>
      </v-alert>
      <v-alert v-if="notFound" type="warning" variant="tonal" icon="mdi-account-question-outline">
        {{ t('users.notFound') }}
        <template #append><v-btn variant="tonal" size="small" @click="router.push('/users')">{{ t('users.backToList') }}</v-btn></template>
      </v-alert>

      <template v-if="!loading && !failed && !notFound">
        <div class="layout" :class="{ single: isCreate }">
          <div class="paper-card formcard">
            <div class="fields">
              <v-text-field
                v-model="form.name"
                :label="t('users.name')"
                :hint="t('users.nameHint')"
                :error-messages="nameError"
                persistent-hint
                prepend-inner-icon="mdi-account-outline"
                autocomplete="username"
                autocapitalize="none"
                autocorrect="off"
                spellcheck="false"
                variant="outlined"
                density="comfortable"
                data-testid="user-name"
                @keydown.enter.prevent="submit"
              />
              <v-text-field
                v-model="form.password"
                :type="form.showPassword ? 'text' : 'password'"
                :label="isCreate ? t('users.password') : t('users.newPassword')"
                :hint="isCreate ? t('users.passwordHint') : t('users.passwordKeep')"
                persistent-hint
                prepend-inner-icon="mdi-key-outline"
                :append-inner-icon="form.showPassword ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
                autocomplete="new-password"
                variant="outlined"
                density="comfortable"
                data-testid="user-password"
                @click:append-inner="form.showPassword = !form.showPassword"
                @keydown.enter.prevent="submit"
              />
            </div>

            <v-alert v-if="nameChanged" type="warning" variant="tonal" density="compact" class="mt-4">{{ t('users.renameWarn') }}</v-alert>
            <div v-if="error" class="errline" role="alert"><v-icon icon="mdi-alert-circle-outline" size="16" />{{ error }}</div>

            <div class="actions">
              <v-btn variant="flat" color="primary" class="act3d act3d-green" :loading="saving" data-testid="user-save" @click="submit">
                {{ isCreate ? t('users.createUser') : t('users.saveChanges') }}
              </v-btn>
              <v-btn variant="tonal" color="info" data-testid="user-cancel" @click="router.push('/users')">{{ t('users.cancel') }}</v-btn>
            </div>
          </div>

          <div v-if="!isCreate && user" class="side">
            <div class="paper-card sidecard status" :class="{ off: user.locked }">
              <div class="sidehead">
                <v-icon :icon="user.locked ? 'mdi-lock-outline' : 'mdi-check-circle-outline'" size="20" :color="user.locked ? 'warning' : 'success'" />
                <span>{{ user.locked ? t('users.accountLocked') : t('users.accountActive') }}</span>
              </div>
              <p class="sidetext">{{ t('users.lastLogin') }}: {{ lastLogin }}</p>
              <v-btn
                variant="tonal"
                :color="user.locked ? 'success' : 'warning'"
                :prepend-icon="user.locked ? 'mdi-lock-open-variant-outline' : 'mdi-lock-outline'"
                :loading="saving"
                data-testid="user-lock"
                @click="ask.kind = user.locked ? 'unlock' : 'lock'"
              >{{ user.locked ? t('users.unlockAccount') : t('users.lockAccount') }}</v-btn>
            </div>

            <div class="paper-card sidecard accesscard">
              <div class="sidehead"><v-icon icon="mdi-shield-key-outline" size="20" color="primary" /><span>{{ t('access.title') }}</span></div>
              <p class="sidetext">{{ t('users.accessSub') }}</p>
              <v-btn variant="tonal" color="primary" prepend-icon="mdi-shield-key-outline" data-testid="user-access" @click="manageAccess">{{ t('users.manageAccess') }}</v-btn>
            </div>

            <div class="paper-card sidecard danger">
              <div class="sidehead"><v-icon icon="mdi-alert-outline" size="20" color="error" /><span>{{ t('users.dangerZone') }}</span></div>
              <p class="sidetext">{{ t('users.deleteDataNote') }}</p>
              <v-btn variant="outlined" color="error" prepend-icon="mdi-delete-outline" data-testid="user-delete" @click="ask.kind = 'delete'">{{ t('users.delete') }}</v-btn>
            </div>
          </div>
        </div>
      </template>
    </template>

    <ConfirmDialog
      :model-value="ask.kind !== ''"
      :title="askTitle"
      :message="askMessage"
      :confirm-label="askConfirm"
      :cancel-label="t('users.cancel')"
      :danger="ask.kind === 'delete'"
      :icon="ask.kind === 'delete' ? 'mdi-delete-outline' : ask.kind === 'lock' ? 'mdi-lock-outline' : 'mdi-lock-open-variant-outline'"
      :confirm-icon="ask.kind === 'delete' ? 'mdi-delete-outline' : ask.kind === 'lock' ? 'mdi-lock-outline' : 'mdi-lock-open-variant-outline'"
      :cancel-icon="'mdi-close'"
      @confirm="runConfirm"
      @cancel="ask.kind = ''"
    />
  </v-container>
</template>

<style scoped>
.formpage {
  max-width: 1000px;
  margin-inline: auto;
  padding: 2px 12px 24px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.backlink {
  align-self: flex-start;
  margin-left: -10px;
  text-transform: none;
}
.headblock {
  padding: 0 2px;
}
.ftitle {
  margin: 0;
  font-size: 1.7rem;
  font-weight: 800;
  color: var(--jp);
}
.fsub {
  margin: 2px 0 0;
  font-size: 0.9rem;
  color: var(--forest);
}
.layout {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(260px, 1fr);
  gap: 10px;
  align-items: start;
}
.layout.single {
  grid-template-columns: minmax(0, 1fr);
}
.formcard {
  padding: 16px 18px;
}
.fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.actions {
  display: flex;
  gap: 8px;
  margin-top: 22px;
  flex-wrap: wrap;
}
.errline {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 10px;
  font-size: 0.85rem;
  color: rgb(var(--v-theme-error));
}
.side {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.sidecard {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
}
.sidecard.status {
  background: rgba(var(--v-theme-success), 0.08);
}
.sidecard.status.off {
  background: rgba(var(--v-theme-warning), 0.1);
}
.sidecard.danger {
  border-color: rgba(var(--v-theme-error), 0.4);
  background: rgba(var(--v-theme-error), 0.05);
}
.sidehead {
  display: flex;
  align-items: center;
  gap: 7px;
  font-weight: 700;
  font-size: 0.95rem;
}
.sidetext {
  margin: 0;
  font-size: 0.82rem;
  color: var(--forest);
}
@media (max-width: 900px) {
  .layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .fields {
    grid-template-columns: minmax(0, 1fr);
  }
  .ftitle {
    font-size: 1.4rem;
  }
}
.v-theme--dark .fsub,
.v-theme--dark .sidetext {
  color: var(--leaf);
}
</style>
