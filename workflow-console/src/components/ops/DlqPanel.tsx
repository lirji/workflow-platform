import { useMemo, useState } from 'react'
import { Alert, App, Button, Grid, Segmented, Space, Table, Tooltip, Typography } from 'antd'
import { ReloadOutlined } from '@ant-design/icons'
import type { ColumnsType } from 'antd/es/table'
import DetailDrawer from './DetailDrawer'
import { DlqStatusTag } from './DlqStatusTag'
import { EmptyState, ErrorState, PageSkeleton } from '../common/AsyncState'
import { DLQ_KEY, useDlq, useReplayAllDlq, useReplayDlq } from '../../hooks/useOps'
import { useBurstInvalidate } from '../../hooks/useTasks'
import { errMsg, opErrorText, statusOf } from '../../api/errors'
import type { DlqRecord } from '../../api/types'

function prettyJson(s: string): string {
  try {
    return JSON.stringify(JSON.parse(s), null, 2)
  } catch {
    return s
  }
}

const fmt = (v: number | null) => (v ? new Date(v).toLocaleString('zh-CN') : '-')

/** Kafka DLQ 死信:status 筛选 + 单条/批量重放(异步最终一致)+ payload 详情。全平台视角(不区分租户)。 */
export default function DlqPanel() {
  const { message, modal } = App.useApp()
  const screens = Grid.useBreakpoint()
  const isMobile = screens.lg === false
  const [status, setStatus] = useState('NEW')
  const [detail, setDetail] = useState<{ title: string; content: string } | null>(null)

  const query = useDlq(status, 100)
  const burst = useBurstInvalidate([DLQ_KEY])
  const replayMut = useReplayDlq()
  const replayAllMut = useReplayAllDlq()
  const rows = useMemo(() => query.data ?? [], [query.data])

  const replayBusy = replayMut.isPending || replayAllMut.isPending

  const confirmReplay = (rec: DlqRecord) => {
    modal.confirm({
      title: '确认重放该死信?',
      content: <span style={{ overflowWrap: 'anywhere' }}>将死信 #{rec.id} 投回 {rec.originalTopic}。消费者将异步处理消息。</span>,
      okText: '确认重放',
      cancelText: '取消',
      onOk: async () => {
        try {
          await replayMut.mutateAsync(rec.id)
          message.info('已重放,消息已投回原 topic(异步最终一致)')
          burst.start()
        } catch (e) {
          if (statusOf(e) === 404) message.warning('该死信不存在或已重放,已刷新')
          else message.error(opErrorText(e))
          void query.refetch()
        }
      },
    })
  }

  const confirmReplayAll = () => {
    modal.confirm({
      title: '确认跨租户批量重放？',
      content: (
        <Space direction="vertical">
          <Typography.Text>列表显示 {rows.length} 条。提交时将从全平台待重放队列中读取最多 500 条，可能包含列表外的消息。</Typography.Text>
          <Typography.Text type="secondary">消息会投回各自的原始主题，消费者将异步处理。只需处理个别消息时，请取消并使用行内重放。</Typography.Text>
        </Space>
      ),
      okText: '确认批量重放',
      okButtonProps: { danger: true },
      cancelText: '再想想',
      onOk: async () => {
        try {
          const { replayed } = await replayAllMut.mutateAsync()
          message.info(replayed > 0 ? `已投回 ${replayed} 条，等待消费者处理` : '无可重放死信')
          burst.start()
        } catch (e) {
          message.error('部分消息可能已投回，请核对待重放和已重放列表后再操作。')
          void query.refetch()
        }
      },
    })
  }

  const columns: ColumnsType<DlqRecord> = [
    { title: '原始 topic', dataIndex: 'originalTopic' },
    { title: 'key', dataIndex: 'msgKey', render: (v: string | null) => <span className="mono">{v ?? '-'}</span> },
    { title: '状态', dataIndex: 'status', render: (v: string) => <DlqStatusTag status={v} /> },
    { title: '入队时间', dataIndex: 'failedAtEpochMs', render: (v: number | null) => fmt(v) },
    {
      title: '错误',
      dataIndex: 'errorMessage',
      render: (v: string | null) => (v ? <Typography.Text ellipsis style={{ maxWidth: 220 }}>{v}</Typography.Text> : '-'),
    },
    {
      title: '操作',
      key: 'op',
      fixed: 'right',
      width: 160,
      render: (_: unknown, r) => (
        <Space size={4}>
          <Button type="link" size="small" disabled={replayBusy || r.status !== 'NEW'} onClick={() => confirmReplay(r)}>
            重放
          </Button>
          <Button type="link" size="small" onClick={() => setDetail({ title: `payload · ${r.originalTopic}`, content: prettyJson(r.payload) })}>
            payload
          </Button>
        </Space>
      ),
    },
  ]

  let body: React.ReactNode
  if (query.isLoading) body = <PageSkeleton />
  else if (query.isError) body = <ErrorState message={errMsg(query.error)} onRetry={() => query.refetch()} />
  else if (rows.length === 0) body = <EmptyState description={status === 'NEW' ? '无待重放死信' : '无已重放死信'} />
  else body = <Table rowKey="id" columns={columns} dataSource={rows} pagination={false} scroll={{ x: 820 }} />

  return (
    <>
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="全平台死信 · 跨租户，列表最多显示 100 条。批量重放最多处理 500 条待重放消息。"
      />
      <Space style={{ marginBottom: 16 }} wrap>
        <Segmented
          value={status}
          onChange={(v) => setStatus(v as string)}
          options={[
            { label: '待重放(NEW)', value: 'NEW' },
            { label: '已重放(REPLAYED)', value: 'REPLAYED' },
          ]}
        />
        <Tooltip title={isMobile ? '请在桌面执行' : undefined}>
          <Button
            danger
            onClick={confirmReplayAll}
            disabled={isMobile || query.isError || replayBusy || status !== 'NEW' || rows.length === 0}
            loading={replayAllMut.isPending}
          >
            批量重放
          </Button>
        </Tooltip>
        <Button icon={<ReloadOutlined />} onClick={() => query.refetch()} loading={query.isFetching}>
          刷新
        </Button>
      </Space>
      {body}

      <DetailDrawer
        open={!!detail}
        title={detail?.title ?? ''}
        content={detail?.content ?? ''}
        onClose={() => setDetail(null)}
      />
    </>
  )
}
