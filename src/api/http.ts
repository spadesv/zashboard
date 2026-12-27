import { showNotification } from '@/helper/notification'
import { getUrlFromBackend } from '@/helper/utils'
import {
  activeBackend,
  activeUuid,
  backendManagerView,
  backendSession,
  openBackendManager,
} from '@/store/setup'
import axios, { AxiosError } from 'axios'
import { nextTick } from 'vue'
const sessions = new WeakMap<object, number>()
axios.interceptors.request.use(
  (config) => {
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
  null,
  async (
    error: AxiosError<{
      message: string
    }>,
  ) => {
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
          showNotification({ content: 'unauthorizedTip' })
        })
      }
    }

    return Promise.reject(error)
  },
)
