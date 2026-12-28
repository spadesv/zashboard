import { backendSession } from '@/store/setup'
import type { Rule, RuleProvider } from '@/types'
import { ref } from 'vue'
import { driver } from './driver'

export const rules = ref<Rule[]>([])
export const ruleProviderList = ref<RuleProvider[]>([])

let request = 0
export const fetchRules = async () => {
  const id = ++request
  const session = backendSession
  const payload = await driver().rules.fetch()
  if (id !== request || session !== backendSession) return

  rules.value = payload.rules
  ruleProviderList.value = payload.providers
}

export const toggleRuleDisabled = (rule: Rule, disabled: boolean) =>
  driver().rules.toggleDisabled(rule, disabled)

export const updateRuleProvider = (name: string) => driver().rules.updateProvider(name)
