import type { Kind } from '../shared/model'
import type { Spec } from './fields'
export const personal: Partial<Record<Kind, Spec>> = {
  entry: {
    area: '财务',
    dated: true,
    placeholder: '收支摘要，例如 午餐',
    status: ['支出', '收入', '转账', '退款'],
    fields: [
      ['amountCents', '金额（元）', 'money'],
      ['category', '分类'],
      ['account', '账户 / 转出账户', 'account'],
      ['to', '转入账户', 'account'],
    ],
  },
  account: {
    area: '财务',
    dated: true,
    status: ['现金', '银行存款', '其他资产', '负债'],
    fields: [['initialCents', '期初余额（负债填正数，元）', 'money']],
  },
  budget: {
    area: '财务',
    dated: true,
    fields: [
      ['amountCents', '预算金额（元）', 'money'],
      ['category', '预算分类（留空为月度总预算）'],
    ],
  },
  saving: {
    area: '财务',
    fields: [
      ['amountCents', '目标金额（元）', 'money'],
      ['savedCents', '已储蓄（元）', 'money'],
      ['monthlyCents', '预计每月储蓄（元）', 'money'],
    ],
  },
  journal: {
    area: '生活',
    dated: true,
    status: ['平静', '开心', '充实', '疲惫', '难过', '焦虑', '其他'],
    fields: [
      ['weather', '天气'],
      ['important', '重要日记', ['否', '是']],
    ],
  },
  habit: {
    area: '生活',
    dated: true,
    status: ['进行中', '暂停'],
    fields: [
      ['frequency', '频率', ['每日', '每周']],
      ['goal', '每周期目标次数', 'number'],
    ],
  },
  collection: {
    area: '生活',
    status: ['想看', '进行中', '已完成'],
    fields: [
      ['category', '类型', ['电影', '电视剧', '游戏', '书籍', '播客', '展览']],
      ['rating', '评分（0 至 10）', 'number'],
      ['finished', '完成日期', 'date'],
      ['author', '创作者'],
    ],
    body: '个人感想',
  },
  wish: {
    area: '生活',
    status: ['计划中', '进行中', '已实现'],
    fields: [
      [
        'category',
        '类别',
        ['旅行目的地', '想做的事情', '想学的技能', '想拥有的物品', '纪念时刻', '长期目标'],
      ],
      ['finished', '实现日期', 'date'],
    ],
  },
  review: { dated: true, fields: [['period', '回顾周期', ['周', '月', '季度', '年']]] },
}
