<template>
  <div class="plugin-list">
    <div class="toolbar">
      <el-button type="primary" :disabled="!organizationReady" @click="openCreateDialog">{{ t('plugin.addTitle') }}</el-button>
    </div>

    <div v-if="organizationFailed" class="read-error" role="alert">
      {{ t('organization.messages.loadFailed') }}
      <button type="button" :disabled="organizationLoading" @click="loadOrganizations">{{ t('pluginSession.retry') }}</button>
    </div>
    <div v-if="listFailed && !loading" class="read-error" role="alert">
      {{ t('plugin.messages.loadFailed') }}
      <button type="button" @click="loadData">{{ t('pluginSession.retry') }}</button>
    </div>
    <el-card v-else shadow="never">
      <el-table :data="tableData" v-loading="loading" :aria-busy="loading" :inert="loading" stripe>
        <el-table-column prop="id" :label="t('plugin.pluginId')" width="160" />
        <el-table-column prop="name" :label="t('plugin.displayName')" min-width="120" />
        <el-table-column prop="url" :label="t('common.url')" min-width="200" show-overflow-tooltip />
        <el-table-column :label="t('organization.binding')" min-width="180">
          <template #default="{ row }">
            <span>{{ getOrganizationLabel(row.organization_name) }}</span>
          </template>
        </el-table-column>
        <el-table-column :label="t('plugin.accessScope')" min-width="150">
          <template #default="{ row }">
            <span>{{ getAccessScopeLabel(row.access_scope) }}</span>
          </template>
        </el-table-column>
        <el-table-column :label="t('common.enabled')" width="80">
          <template #default="{ row }">
            <el-switch
              :model-value="!!row.enabled"
              :loading="isPluginTogglePending(row.id)"
              :disabled="isPluginTogglePending(row.id)"
              :before-change="() => handleEnabledBeforeChange(row)"
            />
          </template>
        </el-table-column>
        <el-table-column prop="version" :label="t('common.version')" width="100" />
        <el-table-column :label="t('common.actions')" width="160" fixed="right">
          <template #default="{ row }">
            <el-button size="small" :disabled="!organizationReady" @click="openEditDialog(row)">{{ t('common.edit') }}</el-button>
            <el-button size="small" type="danger" @click="handleDelete(row)">{{ t('common.delete') }}</el-button>
          </template>
        </el-table-column>
      </el-table>

      <el-pagination
        class="pagination"
        v-model:current-page="pagination.page"
        v-model:page-size="pagination.perPage"
        :total="pagination.total"
        :page-sizes="[10, 20, 50]"
        layout="total, sizes, prev, pager, next"
        @size-change="pagination.page = 1"
      />
    </el-card>

    <el-dialog v-model="dialogVisible" :title="editingId ? t('plugin.editTitle') : t('plugin.addTitle')" width="min(600px, 94vw)">
      <el-form :model="form" :rules="rules" ref="formRef" label-width="110px">
        <el-form-item :label="t('plugin.pluginId')" prop="id">
          <el-input v-model="form.id" :placeholder="t('plugin.pluginIdPlaceholder')" :disabled="!!editingId" />
        </el-form-item>
        <el-form-item :label="t('plugin.displayName')" prop="name">
          <el-input v-model="form.name" :placeholder="t('plugin.namePlaceholder')" />
        </el-form-item>
        <el-form-item :label="t('common.url')" prop="url">
          <el-input v-model="form.url" placeholder="https://..." />
        </el-form-item>
        <el-form-item :label="t('organization.binding')">
          <el-select
            v-model="form.organization_name"
            :placeholder="t('plugin.organizationPlaceholder')"
            clearable
            style="width: 100%"
          >
            <el-option :label="t('organization.publicOption')" value="" />
            <el-option
              v-for="organization in organizations"
              :key="organization.id"
              :label="organization.title"
              :value="organization.name"
            />
          </el-select>
        </el-form-item>
        <el-form-item :label="t('plugin.accessScope')">
          <el-select
            v-model="form.access_scope"
            :placeholder="t('plugin.accessScopePlaceholder')"
            style="width: 100%"
          >
            <el-option :label="t('plugin.accessScopes.rootOnly')" value="root-only" />
            <el-option :label="t('plugin.accessScopes.adminOnly')" value="admin-only" />
            <el-option :label="t('plugin.accessScopes.managerOnly')" value="manager-only" />
            <el-option :label="t('plugin.accessScopes.authOnly')" value="auth-only" />
          </el-select>
        </el-form-item>
        <el-form-item :label="t('common.icon')">
          <el-input v-model="form.icon" :placeholder="t('plugin.iconPlaceholder')" />
        </el-form-item>
        <el-form-item :label="t('common.enabled')">
          <el-switch v-model="form.enabled" />
        </el-form-item>
        <el-form-item :label="t('common.order')">
          <el-input-number v-model="form.order" :min="0" />
        </el-form-item>
        <el-form-item :label="t('common.version')">
          <el-input v-model="form.version" :placeholder="t('plugin.versionPlaceholder')" />
        </el-form-item>
        <el-form-item :label="t('plugin.pluginOrigin')">
          <el-input
            :model-value="derivedPluginOrigin"
            :placeholder="t('plugin.pluginOriginPlaceholder')"
            disabled
          />
        </el-form-item>
        <el-form-item :label="t('plugin.allowedHostOrigins')">
          <el-select
            v-model="form.allowed_host_origins"
            multiple
            filterable
            allow-create
            default-first-option
            clearable
            collapse-tags
            collapse-tags-tooltip
            :reserve-keyword="false"
            style="width: 100%"
            :placeholder="t('plugin.allowedHostOriginsPlaceholder')"
          />
          <div class="form-hint">{{ t('plugin.allowedHostOriginsHint') }}</div>
        </el-form-item>
        <el-form-item :label="t('common.description')">
          <el-input v-model="form.description" type="textarea" :rows="2" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" :loading="submitting" @click="handleSubmit">{{ t('common.confirm') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import {
  ElButton,
  ElCard,
  ElDialog,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElLoadingDirective as vLoading,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElPagination,
  ElSelect,
  ElSwitch,
  ElTable,
  ElTableColumn,
} from 'element-plus'
import 'element-plus/es/components/button/style/css'
import 'element-plus/es/components/card/style/css'
import 'element-plus/es/components/dialog/style/css'
import 'element-plus/es/components/form/style/css'
import 'element-plus/es/components/form-item/style/css'
import 'element-plus/es/components/input/style/css'
import 'element-plus/es/components/input-number/style/css'
import 'element-plus/es/components/loading/style/css'
import 'element-plus/es/components/message/style/css'
import 'element-plus/es/components/message-box/style/css'
import 'element-plus/es/components/option/style/css'
import 'element-plus/es/components/pagination/style/css'
import 'element-plus/es/components/select/style/css'
import 'element-plus/es/components/switch/style/css'
import 'element-plus/es/components/table/style/css'
import 'element-plus/es/components/table-column/style/css'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useLatestRead } from '../composables/useLatestRead'
import { useI18n } from 'vue-i18n'
import type { FormInstance, FormRules } from 'element-plus'
import {
  createPlugin,
  deletePlugin,
  getOrganizations,
  getPlugins,
  updatePlugin,
  type OrganizationItem,
  type PluginItem,
} from '../api'
import { notifyHostPluginRegistryChanged } from '../utils/hostEvents'
import { mergeNameI18nForLocale, type NameI18nSource } from '../utils/nameI18n'

const { t, locale } = useI18n()

const { pending: loading, failed: listFailed, run: readList } = useLatestRead()
const {
  pending: organizationLoading,
  failed: organizationFailed,
  loaded: organizationLoaded,
  run: readOrganizations,
} = useLatestRead()
const organizationReady = computed(() => organizationLoaded.value && !organizationFailed.value && !organizationLoading.value)
const submitting = ref(false)
const tableData = ref<PluginItem[]>([])
const organizations = ref<OrganizationItem[]>([])
const togglingPluginIds = reactive<Record<string, boolean>>({})
const dialogVisible = ref(false)
const editingId = ref<string | null>(null)
const formRef = ref<FormInstance>()

const pagination = reactive({ page: 1, perPage: 20, total: 0 })

const form = reactive({
  id: '',
  name: '',
  name_i18n: null as NameI18nSource,
  url: '',
  organization_name: '',
  access_scope: 'auth-only' as PluginItem['access_scope'],
  icon: '',
  enabled: true,
  order: 0,
  version: '',
  allowed_host_origins: [] as string[],
  description: '',
})

const pluginIdPattern = /^[a-zA-Z0-9-]+$/

const rules: FormRules = {
  id: [
    { required: true, message: () => t('plugin.messages.idRequired'), trigger: 'blur' },
    {
      pattern: pluginIdPattern,
      message: () => t('plugin.messages.idInvalid'),
      trigger: ['blur', 'change'],
    },
  ],
  name: [{ required: true, message: () => t('plugin.messages.displayNameRequired'), trigger: 'blur' }],
  url: [{ required: true, message: () => t('plugin.messages.urlRequired'), trigger: 'blur' }],
}

function getOrganizationLabel(organizationName: string | null) {
  if (!organizationName) {
    return t('organization.publicOption')
  }

  const canonicalOrganizationName = resolveOrganizationName(organizationName)
  const organization = organizations.value.find((item) => item.name === canonicalOrganizationName)
  return organization?.title || organizationName
}

function resolveOrganizationName(organizationName: string | null | undefined) {
  const normalizedName = organizationName?.trim() ?? ''
  if (!normalizedName) {
    return ''
  }

  const organization = organizations.value.find((item) => item.name === normalizedName)
  return organization?.name ?? normalizedName
}

function getAccessScopeLabel(accessScope: PluginItem['access_scope']) {
  switch (accessScope) {
    case 'admin-only':
      return t('plugin.accessScopes.adminOnly')
    case 'manager-only':
      return t('plugin.accessScopes.managerOnly')
    case 'root-only':
      return t('plugin.accessScopes.rootOnly')
    default:
      return t('plugin.accessScopes.authOnly')
  }
}

function getOriginFromUrl(value: string) {
  try {
    return new URL(value).origin
  } catch {
    return ''
  }
}

function normalizeOriginList(values: string[]) {
  const seen = new Set<string>()
  const origins: string[] = []

  values.forEach((value) => {
    const origin = getOriginFromUrl(value.trim())
    if (!origin || seen.has(origin)) return
    seen.add(origin)
    origins.push(origin)
  })

  return origins
}

const derivedPluginOrigin = computed(() => getOriginFromUrl(form.url))

function isPluginTogglePending(pluginId: string) {
  return togglingPluginIds[pluginId] === true
}

async function handleEnabledBeforeChange(row: PluginItem) {
  const nextEnabled = row.enabled ? 0 : 1
  const confirmMessage = nextEnabled
    ? t('plugin.enableConfirm', { name: row.name })
    : t('plugin.disableConfirm', { name: row.name })

  try {
    await ElMessageBox.confirm(confirmMessage, t('plugin.toggleConfirmTitle'), {
      type: 'warning',
    })
  } catch {
    return false
  }

  togglingPluginIds[row.id] = true

  try {
    const { data } = await updatePlugin({
      id: row.id,
      enabled: nextEnabled,
    })

    if (data.code === 0) {
      row.enabled = nextEnabled
      ElMessage.success(t('common.messages.updateSuccess'))
      notifyHostPluginRegistryChanged()
    } else {
      ElMessage.error(data.message || t('common.messages.operationFailed'))
    }
  } catch {
    ElMessage.error(t('common.messages.operationFailed'))
  } finally {
    delete togglingPluginIds[row.id]
  }

  return false
}

function loadData() {
  const params = { page: pagination.page, per_page: pagination.perPage }
  return readList(
    signal => getPlugins(params, signal),
    ({ data }) => {
      if (data.code !== 0 || !Array.isArray(data.data?.items) || !Number.isFinite(data.data.total)) {
        throw new Error('Invalid plugin page')
      }
      tableData.value = data.data.items
      pagination.total = data.data.total
    },
  )
}

function loadOrganizations() {
  return readOrganizations(
    signal => getOrganizations(signal),
    ({ data }) => {
      if (data.code !== 0 || !Array.isArray(data.data)) throw new Error('Invalid organization list')
      organizations.value = data.data
    },
  )
}

function resetForm() {
  Object.assign(form, {
    id: '',
    name: '',
    name_i18n: null,
    url: '',
    organization_name: '',
    access_scope: 'auth-only',
    icon: '',
    enabled: true,
    order: 0,
    version: '',
    allowed_host_origins: [],
    description: '',
  })
}

function openCreateDialog() {
  if (!organizationReady.value) return
  editingId.value = null
  resetForm()
  dialogVisible.value = true
}

function openEditDialog(row: PluginItem) {
  if (!organizationReady.value) return
  editingId.value = row.id
  Object.assign(form, {
    id: row.id,
    name: row.name,
    name_i18n: row.name_i18n ?? null,
    url: row.url,
    organization_name: resolveOrganizationName(row.organization_name),
    access_scope: row.access_scope || 'auth-only',
    icon: row.icon || '',
    enabled: !!row.enabled,
    order: row.order,
    version: row.version || '',
    allowed_host_origins: row.allowed_host_origins || [],
    description: row.description || '',
  })
  dialogVisible.value = true
}

async function handleSubmit() {
  if (submitting.value || !organizationReady.value) return
  if (!formRef.value) return

  await formRef.value.validate(async (valid) => {
    if (!valid) return

    submitting.value = true
    try {
      const invalidAllowedHostOrigin = form.allowed_host_origins.find((value) => {
        const trimmed = value.trim()
        return trimmed !== '' && getOriginFromUrl(trimmed) === ''
      })
      if (invalidAllowedHostOrigin) {
        ElMessage.error(t('plugin.messages.allowedHostOriginInvalid'))
        return
      }

      const payload = {
        ...form,
        enabled: form.enabled ? 1 : 0,
        name_i18n: mergeNameI18nForLocale(form.name_i18n, locale.value, form.name),
        organization_name: resolveOrganizationName(form.organization_name) || null,
        allowed_host_origins: normalizeOriginList(form.allowed_host_origins),
      }

      if (editingId.value) {
        const { data } = await updatePlugin(payload)
        if (data.code === 0) {
          ElMessage.success(t('common.messages.updateSuccess'))
          notifyHostPluginRegistryChanged()
          dialogVisible.value = false
          loadData()
        } else {
          ElMessage.error(data.message || t('common.messages.operationFailed'))
        }
      } else {
        const { data } = await createPlugin(payload)
        if (data.code === 0) {
          ElMessage.success(t('common.messages.createSuccess'))
          notifyHostPluginRegistryChanged()
          dialogVisible.value = false
          loadData()
        } else {
          ElMessage.error(data.message || t('common.messages.operationFailed'))
        }
      }
    } catch {
      ElMessage.error(t('common.messages.operationFailed'))
    } finally {
      submitting.value = false
    }
  })
}

async function handleDelete(row: PluginItem) {
  try {
    await ElMessageBox.confirm(
      t('plugin.deleteConfirm', { name: row.name }),
      t('common.deleteConfirmTitle'),
      { type: 'warning' }
    )
    const { data } = await deletePlugin(row.id)
    if (data.code === 0) {
      ElMessage.success(t('common.messages.deleteSuccess'))
      notifyHostPluginRegistryChanged()
      loadData()
    } else {
      ElMessage.error(data.message || t('common.messages.operationFailed'))
    }
  } catch {
    // 用户取消
  }
}

watch(() => [pagination.page, pagination.perPage], loadData, { immediate: true })
onMounted(loadOrganizations)
</script>

<style scoped>
.plugin-list {
  display: flex;
  flex-direction: column;
  gap: var(--spacing-md);
}

.toolbar {
  display: flex;
  justify-content: flex-end;
}

.pagination {
  margin-top: var(--spacing-md);
  justify-content: flex-end;
}

.form-hint {
  margin-top: 6px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.5;
}
</style>
