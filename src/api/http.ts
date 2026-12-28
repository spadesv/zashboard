import { showNotification } from '@/helper/notification'
import { getUrlFromBackend } from '@/helper/utils'
import {
  activeBackend,
  activeUuid,
  backendManagerView,
  backendSession,
  backendSignal,
  openBackendManager,
} from '@/store/setup'
import axios, { AxiosError } from 'axios'
import { nextTick } from 'vue'
const sessions = new WeakMap<object, number>()
axios.interceptors.request.use(
  (config) => {
    config.signal = backendSignal.value
    config.timeout ||= config.params?.timeout
      ? Number(config.params.timeout) + 5000
      : config.method === 'get'
        ? 15000
        : 60000
    sessions.set(config, backendSession)
    const backend = activeBackend.value

    if (backend) {
      config.baseURL = getUrlFromBackend(backend)

      const token = backend.password

      if (token) {
        config.headers['Authorization'] = 'Bearer ' + token
      } else {
        delete config.headers['Authorization']
      }
    }
    return config
  },
  undefined,
  { synchronous: true },
)

axios.interceptors.response.use(
  (response) => {
    if (sessions.get(response.config) !== backendSession) throw new axios.CanceledError()
    return response
  },
  async (
    error: AxiosError<{
      message: string
    }>,
  ) => {
    if (error.config && sessions.get(error.config) !== backendSession)
      throw new axios.CanceledError()
    if (
      error.status === 401 &&
      activeUuid.value &&
      error.config &&
      sessions.get(error.config) === backendSession
    ) {
      const uuid = activeUuid.value
      const alreadyEditing =
        backendManagerView.value?.mode === 'edit' && backendManagerView.value.uuid === uuid

      if (!alreadyEditing) {
        openBackendManager({ mode: 'edit', uuid })
        nextTick(() => {
          if (activeUuid.value === uuid && sessions.get(error.config!) === backendSession)
            showNotification({ content: 'unauthorizedTip' })
        })
      }
    }

    return Promise.reject(error)
  },
)
