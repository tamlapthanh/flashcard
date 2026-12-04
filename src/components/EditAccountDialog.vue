<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { api, ApiError } from '../api';
import { t } from '../i18n';
import { describeLastLogin } from '../lib/lastLogin';
import { cleanNewUserName, validPassword, validUserName } from '../lib/users';
import { settings } from '../settings';
import type { ManagedUser, UserPatch } from '../types';

/*
 * The account popup behind a user's name on the Users screen: rename, reset the password, lock/unlock and delete the login.
 * The decks and voices stay in the access panel (the gear at the end of the row). Deleting removes the login only.
 */
const props = defineProps<{ modelValue: boolean; user: ManagedUser | null }>();
const emit = defineEmits<{ 'update:modelValue': [value: boolean]; saved: [user: string]; deleted: []; changed: [] }>();

const name = ref('');
const password = ref('');
const showPassword = ref(false);
const locked = ref(false);
const saving = ref(false);
const error = ref('');
const confirmDelete = ref(false);

watch(
  () => [props.modelValue, props.user] as const,
  () => {
    if (!props.modelValue || !props.user) return;
    name.value = props.user.user;
    password.value = '';
    showPassword.value = false;
    locked.value = props.user.locked;
    error.value = '';
    confirmDelete.value = false;
  },
  { immediate: true }
);

const nameChanged = computed(() => cleanNewUserName(name.value) !== '' && cleanNewUserName(name.value) !== props.user?.user);
/** A space anywhere in the login name is refused (the server would refuse the name too). */
const nameError = computed(() => (/\s/.test(name.value) ? t('users.nameNoSpace') : ''));
const lastLogin = computed(() => {
  const info = describeLastLogin(props.user?.lastLoginAt ?? null, new Date(), settings.language === 'vi' ? 'vi-VN' : 'en-US');
  if (info.kind === 'never') return t('users.neverLoggedIn');
  if (info.kind === 'today') return t('users.lastLoginToday', { time: info.time });
  if (info.kind === 'yesterday') return t('users.lastLoginYesterday', { time: info.time });
  if (info.kind === 'days') return t('users.lastLoginDays', { n: info.days });
  return info.date;
});

function close(): void {
  emit('update:modelValue', false);
}

function messageFor(e: unknown): string {
  if (e instanceof ApiError && e.status === 409) return t('users.exists');
  if (e instanceof ApiError && e.status === 404) return t('users.missing');
  if (e instanceof ApiError && e.status === 400) return t('users.invalid');
  return t('users.fail');
}

function validationError(): string {
  if (!validUserName(name.value)) return t('users.badName');
  if (password.value !== '' && !validPassword(password.value)) return t('users.badPassword');
  if (cleanNewUserName(name.value) === props.user?.user && password.value === '') return t('users.nothing');
  return '';
}

async function save(): Promise<void> {
  if (saving.value || !props.user) return;
  const invalid = validationError();
  if (invalid) {
    error.value = invalid;
    return;
  }
  error.value = '';
  saving.value = true;
  try {
    const next = cleanNewUserName(name.value);
    const patch: UserPatch = {};
    if (next !== props.user.user) patch.user = next;
    if (password.value !== '') patch.password = password.value;
    const changed = await api.updateUser(props.user.user, patch);
    emit('saved', changed.user);
    close();
  } catch (e) {
    error.value = messageFor(e);
  } finally {
    saving.value = false;
  }
}

async function toggleLock(): Promise<void> {
  if (saving.value || !props.user) return;
  saving.value = true;
  error.value = '';
  try {
    const changed = await api.updateUser(props.user.user, { locked: !locked.value });
    locked.value = changed.locked;
    emit('changed');
  } catch (e) {
    error.value = messageFor(e);
  } finally {
    saving.value = false;
  }
}

async function removeUser(): Promise<void> {
  if (saving.value || !props.user) return;
  saving.value = true;
  error.value = '';
  try {
    await api.deleteUser(props.user.user);
    confirmDelete.value = false;
    emit('deleted');
    close();
  } catch (e) {
    error.value = messageFor(e);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <v-dialog :model-value="modelValue" max-width="560" @update:model-value="emit('update:modelValue', $event)">
    <v-card v-if="user" class="editdlg" data-testid="edit-account-dialog">
      <div class="dhead">
        <div class="dtitle">{{ t('users.editTitle', { user: user.user }) }}</div>
        <v-btn icon="mdi-close" variant="text" size="small" :aria-label="t('users.cancel')" @click="close" />
      </div>

      <div class="dbody">
        <div class="dstatus">
          <v-chip v-if="locked" size="small" color="error" variant="tonal" prepend-icon="mdi-lock-outline">{{ t('users.statusLocked') }}</v-chip>
          <v-chip v-else size="small" color="success" variant="tonal" prepend-icon="mdi-check-circle-outline">{{ t('users.statusActive') }}</v-chip>
          <span class="dlast">{{ t('users.lastLogin') }}: {{ lastLogin }}</span>
        </div>

        <v-text-field
          v-model="name"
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
          data-testid="edit-account-name"
        />
        <v-text-field
          v-model="password"
          :type="showPassword ? 'text' : 'password'"
          :label="t('users.newPassword')"
          :hint="t('users.passwordKeep')"
          persistent-hint
          prepend-inner-icon="mdi-key-outline"
          :append-inner-icon="showPassword ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
          autocomplete="new-password"
          variant="outlined"
          density="comfortable"
          data-testid="edit-account-password"
          @click:append-inner="showPassword = !showPassword"
        />

        <v-alert v-if="nameChanged" type="warning" variant="tonal" density="compact" class="mt-3">{{ t('users.renameWarn') }}</v-alert>
        <div v-if="error" class="errline" role="alert"><v-icon icon="mdi-alert-circle-outline" size="16" />{{ error }}</div>

        <div class="dactions">
          <v-btn variant="tonal" color="info" @click="close">{{ t('users.cancel') }}</v-btn>
          <v-btn variant="flat" color="primary" class="act3d act3d-green" :loading="saving" data-testid="edit-account-save" @click="save">
            {{ t('users.saveChanges') }}
          </v-btn>
        </div>

        <div class="ddanger">
          <div class="dtitlesmall">{{ t('users.dangerZone') }}</div>
          <p class="dnote">{{ t('users.deleteDataNote') }}</p>
          <div v-if="!confirmDelete" class="ddangerrow">
            <v-btn
              variant="tonal"
              :color="locked ? 'success' : 'warning'"
              :prepend-icon="locked ? 'mdi-lock-open-variant-outline' : 'mdi-lock-outline'"
              :loading="saving"
              data-testid="edit-account-lock"
              @click="toggleLock"
            >{{ locked ? t('users.unlockAccount') : t('users.lockAccount') }}</v-btn>
            <v-btn variant="outlined" color="error" prepend-icon="mdi-delete-outline" @click="confirmDelete = true">{{ t('users.delete') }}</v-btn>
          </div>
          <div v-else class="dconfirm">
            <span>{{ t('users.deleteAsk') }}</span>
            <div class="dconfirmactions">
              <v-btn variant="text" size="small" @click="confirmDelete = false">{{ t('users.cancel') }}</v-btn>
              <v-btn variant="flat" color="error" size="small" :loading="saving" data-testid="edit-account-delete" @click="removeUser">{{ t('users.delete') }}</v-btn>
            </div>
          </div>
        </div>
      </div>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.editdlg {
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-on-surface));
  max-height: 90dvh;
  overflow-y: auto;
}
.dhead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 12px 18px;
  background: rgba(var(--v-theme-warning), 0.12);
  border-bottom: 1px solid var(--paper-edge);
}
.dtitle {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 1.08rem;
  font-weight: 800;
  color: var(--jp);
}
.dbody {
  padding: 14px 18px 18px;
}
.dstatus {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}
.dlast {
  font-size: 0.8rem;
  color: var(--forest);
}
.ddangerrow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.dactions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 14px;
}
.ddanger {
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px solid var(--paper-edge);
}
.dtitlesmall {
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: rgb(var(--v-theme-error));
}
.dnote {
  margin: 4px 0 8px;
  font-size: 0.8rem;
  color: var(--forest);
}
.dconfirm {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border-radius: 10px;
  font-size: 0.82rem;
  background: rgba(var(--v-theme-error), 0.08);
  color: rgb(var(--v-theme-error));
}
.dconfirmactions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
}
.errline {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 8px;
  font-size: 0.82rem;
  color: rgb(var(--v-theme-error));
}
.v-theme--dark .dlast,
.v-theme--dark .dnote {
  color: var(--leaf);
}
</style>
