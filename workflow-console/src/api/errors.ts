import type { AxiosError } from 'axios'
import type { ApiError } from './types'

/** 网关超时或服务故障不能证明写入失败，也不应展示服务内部异常。 */
export function errMsg(e: unknown, fallback = '请求失败'): string {
  const ax = e as AxiosError<ApiError> | undefined
  const status = ax?.response?.status
  if (e instanceof Error && !ax?.isAxiosError && !status && !ax?.code) return e.message || fallback
  if (status === 401) return '登录已失效，请重新登录'
  if (status === 403) return '当前账号没有访问权限'
  if (status === 429) return '请求过于频繁，请稍后再试'
  if (status === 408 || ax?.code === 'ECONNABORTED' || ax?.code === 'ETIMEDOUT') return '请求超时，请刷新核对最新状态'
  if (status !== undefined && status >= 500) return '服务暂时不可用，请稍后刷新核对状态'
  if (ax?.code === 'ERR_NETWORK') return '网络连接中断，请检查网络并刷新核对状态'
  const detail = ax?.response?.data?.message
  return typeof detail === 'string' && detail.trim() ? detail : fallback
}

/** 取 HTTP 状态码(用于 409/400 分支)。 */
export function statusOf(e: unknown): number | undefined {
  return (e as AxiosError | undefined)?.response?.status
}

/**
 * 运维操作错误 → 友好文案。403 越权、5xx 中性兜底(Flowable 未映射异常);
 * 其余(404 死信不存在/已重放、409 冲突)读后端 message(companion 已补齐)。
 */
export function opErrorText(e: unknown): string {
  const s = statusOf(e)
  if (s === 403) return '无权限执行该操作(需 ADMIN)'
  if (s !== undefined && s >= 500) return '操作失败,请刷新后重试'
  return errMsg(e, '操作失败,请刷新后重试')
}
