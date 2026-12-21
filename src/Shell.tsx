import { useState, Suspense } from 'react'
import {
  House,
  CircleHelp,
  QrCode,
  RefreshCw,
  Inbox,
  CalendarDays,
  CircleCheckBig,
  PanelsTopLeft,
  GraduationCap,
  BriefcaseBusiness,
  FolderKanban,
  Wallet,
  Leaf,
  BookOpen,
  ChartNoAxesCombined,
  Settings2,
  PanelLeft,
  Search,
  Moon,
  Sun,
  Timer,
  Plus,
  ChevronRight,
  Menu,
  HardDrive,
  ChevronDown,
  Star,
  Archive,
  History,
  Trash2,
  FlaskConical,
  X,
  SlidersHorizontal,
  TimerReset,
} from 'lucide-react'
import { useApp } from './app'
import { Guide, useGuide } from './Guide'
import { phone, phoneInfo } from './mobile'
import { clock, elapsed, pages, type Page } from '../shared/model'
import { IconButton } from './ui'
import { Home } from './Home'
import { Tasks, InboxPage, Projects, Library } from './Core'
import { Calendar } from './Calendar'
import { Academics, Career, Work } from './Professional'
import { Review, AreaView } from './Review'
import { Finance, Life } from './Life'
import { Settings } from './Settings'
const icons = {
  home: House,
  inbox: Inbox,
  calendar: CalendarDays,
  tasks: CircleCheckBig,
  projects: FolderKanban,
  academics: GraduationCap,
  career: BriefcaseBusiness,
  work: PanelsTopLeft,
  finance: Wallet,
  life: Leaf,
  library: BookOpen,
  review: ChartNoAxesCombined,
  settings: Settings2,
}
const current = Object.keys(pages) as Page[]
export function Shell() {
  const {
    state: { prefs: p, timer },
    live,
    page,
    go,
    preferences,
    open,
    dark,
    now,
    space,
    switchSpace,
    area,
  } = useApp()
  const [mobile, toggle] = useState(false)
  const [menu, drop] = useState(false)
  const guide = useGuide()
  const nav = p.nav.filter((n) => current.includes(n.id) && (!n.hidden || n.id === 'home'))
  const here = nav.find((n) => n.id === page)
  const collapse = p.collapsed && !mobile
  const navigate = (id: Page) => {
    go(id)
    toggle(false)
    drop(false)
  }
  const demo = space === 'demo'
  const inbox = live.filter((i) => i.kind === 'inbox').length
  const Component =
    area && page === 'projects'
      ? AreaView
      : (
          {
            home: Home,
            inbox: InboxPage,
            tasks: Tasks,
            projects: Projects,
            calendar: Calendar,
            academics: Academics,
            career: Career,
            work: Work,
            finance: Finance,
            life: Life,
            review: Review,
            library: Library,
            settings: Settings,
          } as Partial<Record<Page, React.ComponentType>>
        )[page] || Home
  return (
    <div
      className={
        'shell ' +
        (phone ? 'android ' : '') +
        (collapse ? 'collapsed ' : '') +
        (mobile ? 'mobile-open' : '')
      }
    >
      {mobile && (
        <button className="sidebar-shade" aria-label="关闭侧栏" onClick={() => toggle(false)} />
      )}
      <aside className="sidebar">
        <div className="brand">
          <button
            className="brand-link"
            type="button"
            aria-label="返回首页"
            onClick={() => navigate('home')}
          >
            <img src="/sprout.svg" alt="自留地" />
            <b>自留地</b>
            <small>通用版</small>
          </button>
          <IconButton
            className="desktop"
            label={collapse ? '展开侧栏' : '收起侧栏'}
            onClick={() => preferences({ collapsed: !p.collapsed })}
          >
            <PanelLeft />
          </IconButton>
          <IconButton className="mobile" label="关闭导航" onClick={() => toggle(false)}>
            <X />
          </IconButton>
        </div>
        <button
          className="side-search"
          title="全局搜索"
          onClick={() => {
            open('command')
            toggle(false)
          }}
        >
          <Search />
          <span>搜索</span>
          <kbd>Ctrl K</kbd>
        </button>
        <nav>
          {nav.map((n, index) => {
            const Icon = icons[n.id]
            return (
              <div key={n.id}>
                {nav[index - 1]?.group !== n.group && (
                  <div className="nav-label">
                    <span>{n.group || '其他'}</span>
                  </div>
                )}
                <button
                  aria-current={page === n.id && !area ? 'page' : undefined}
                  title={n.label}
                  onClick={() => navigate(n.id)}
                >
                  <Icon />
                  <span>{n.label}</span>
                  {n.id === 'inbox' && inbox > 0 && <em>{inbox}</em>}
                </button>
              </div>
            )
          })}
          {p.custom.some((n) => !n.hidden && !n.archived) && (
            <div className="nav-label">
              <span>我的领域</span>
            </div>
          )}
          {p.custom
            .filter((n) => !n.hidden && !n.archived)
            .map((n) => (
              <button
                title={n.label}
                className="custom-link"
                key={n.area}
                aria-current={area === n.area ? 'page' : undefined}
                onClick={() => {
                  go('projects', n.area)
                  toggle(false)
                }}
              >
                <FolderKanban />
                <span>{n.label}</span>
              </button>
            ))}
        </nav>
        <div className="sidebar-foot">
          <button
            title="设置"
            className={page === 'settings' ? 'current' : ''}
            onClick={() => navigate('settings')}
          >
            <Settings2 />
            <span>设置</span>
          </button>
          {menu && (
            <div className="workspace-menu menu-list">
              <button
                onClick={() => {
                  drop(false)
                  toggle(false)
                  open('recent')
                }}
              >
                <History />
                最近访问
              </button>
              <button
                onClick={() => {
                  drop(false)
                  toggle(false)
                  open('favorites')
                }}
              >
                <Star />
                我的收藏
              </button>
              <button
                onClick={() => {
                  drop(false)
                  toggle(false)
                  open('archive')
                }}
              >
                <Archive />
                已归档
              </button>
              <button
                onClick={() => {
                  drop(false)
                  toggle(false)
                  open('trash')
                }}
              >
                <Trash2 />
                回收站
              </button>
              {!phone && (
                <button onClick={switchSpace}>
                  <FlaskConical />
                  {demo ? '进入正式空间' : '体验演示空间'}
                </button>
              )}
            </div>
          )}
          <button className="workspace" title="切换空间与历史" onClick={() => drop(!menu)}>
            <span className="drive">{demo ? <FlaskConical /> : <HardDrive />}</span>
            <div>
              <b>{demo ? '演示空间' : phone ? '安卓工作空间' : '本地工作空间'}</b>
              <small>
                <i />
                {demo ? '数据独立' : '本机保存 · 离线可用'}
              </small>
            </div>
            <ChevronDown />
          </button>
        </div>
      </aside>
      <section className="workspace-main">
        <header className="topbar">
          <IconButton className="mobile" label="打开导航" onClick={() => toggle(true)}>
            <Menu />
          </IconButton>
          <div className="crumbs">
            <span>{here?.group || '自留地'}</span>
            <ChevronRight />
            <strong>{here?.label || pages[page]}</strong>
            {area && page === 'projects' && (
              <>
                <ChevronRight />
                {area}
              </>
            )}
          </div>
          <span className="grow" />
          <IconButton
            className="guide-trigger"
            label="本页使用提示"
            aria-expanded={guide.shown}
            onClick={guide.toggle}
          >
            <CircleHelp />
          </IconButton>
          {demo && (
            <button className="demo-label" aria-label="演示 · 返回正式空间" onClick={switchSpace}>
              <FlaskConical />
              演示<span> · 返回正式空间</span>
            </button>
          )}
          <button
            className={'timer-shortcut ' + (timer ? 'running' : '')}
            onClick={() => open('timer')}
            title="专注计时"
          >
            {timer ? <TimerReset /> : <Timer />}
            <span>{timer ? clock(elapsed(timer, now)) : '专注'}</span>
          </button>
          <span className="vline" />
          {!phone && !demo && (
            <IconButton label="手机同步" className="desktop" onClick={() => open('sync')}>
              <QrCode />
            </IconButton>
          )}
          <IconButton label="搜索" className="mobile" onClick={() => open('command')}>
            <Search />
          </IconButton>
          <IconButton
            label={dark ? '切换浅色' : '切换深色'}
            onClick={() => preferences({ theme: dark ? 'light' : 'dark' })}
          >
            {dark ? <Sun /> : <Moon />}
          </IconButton>
          {page === 'home' && (
            <IconButton label="自定义首页" onClick={() => open('layout')}>
              <SlidersHorizontal />
            </IconButton>
          )}
          {!phone && (
            <button className="primary new" onClick={() => open('quick')} aria-label="快速新建">
              <Plus />
              <span>快速新建</span>
            </button>
          )}
        </header>
        <main className="main" key={page + area}>
          <Guide guide={guide} />
          <Suspense fallback={<p>加载中…</p>}>
            <Component />
          </Suspense>
        </main>
      </section>
      {phone && (
        <nav className="phone-nav" aria-label="常用功能">
          <button aria-current={page === 'home' ? 'page' : undefined} onClick={() => navigate('home')}>
            <House />
            今天
          </button>
          <button
            aria-current={page === 'calendar' ? 'page' : undefined}
            onClick={() => navigate('calendar')}
          >
            <CalendarDays />
            日历
          </button>
          <button className="phone-add" aria-label="快速新建" onClick={() => open('quick')}>
            <Plus />
          </button>
          <button
            aria-current={page === 'library' ? 'page' : undefined}
            onClick={() => navigate('library')}
          >
            <BookOpen />
            笔记
          </button>
          <button onClick={() => open('sync')}>
            <RefreshCw />
            同步{phoneInfo().dirty > 0 && <i aria-label="有待同步记录" />}
          </button>
        </nav>
      )}
    </div>
  )
}
