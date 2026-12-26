import { describe, expect, it } from 'vitest'
import { errMsg, opErrorText, statusOf } from './errors'

const err = (status: number, message?: string) => ({ response: { status, data: message ? { message } : {} } })

describe('opErrorText 运维错误映射', () => {
  it('403 → 越权文案', () => {
    expect(opErrorText(err(403))).toContain('无权限')
  })
  it('5xx → 中性兜底(不吐后端串)', () => {
    expect(opErrorText(err(500, 'NullPointer at ...'))).toBe('操作失败,请刷新后重试')
  })
  it('404/409 → 读后端 message', () => {
    expect(opErrorText(err(404, '死信不存在或已重放'))).toBe('死信不存在或已重放')
    expect(opErrorText(err(409, '状态已变更'))).toBe('状态已变更')
  })
  it('statusOf 取状态码', () => {
    expect(statusOf(err(404))).toBe(404)
  })
})

describe('请求反馈', () => {
  it('服务故障不展示内部异常', () => {
    expect(errMsg(err(503, 'SQL exception'))).toBe('服务暂时不可用，请稍后刷新核对状态')
  })
  it('超时不承诺办理未生效', () => {
    expect(errMsg({ code: 'ECONNABORTED' })).toContain('核对')
    expect(errMsg({ message: 'Network Error' }, '请核对状态')).toBe('请核对状态')
  })
  it('保留明确的业务校验反馈', () => {
    expect(errMsg(err(400, '缺少办理意见'))).toBe('缺少办理意见')
  })
})
