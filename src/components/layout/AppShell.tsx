import React, { useEffect } from 'react'
import { useUIStore } from '../../store'
import Titlebar from './Titlebar'
import Sidebar from './Sidebar'
import NotificationStack from '../ui/NotificationStack'
import GlobalInstructor from '../ui/GlobalInstructor'
import Celebration from '../ui/Celebration'
import ErrorBoundary from '../ErrorBoundary'

// Pages — all fully implemented
import Dashboard from '../../pages/Dashboard'
import Path from '../../pages/Path'
import LessonSearch from '../../pages/LessonSearch'
import SqlAcademy from '../../pages/SqlAcademy'
import PythonAcademy from '../../pages/PythonAcademy'
import ExcelAcademy from '../../pages/ExcelAcademy'
import PowerBIAcademy from '../../pages/PowerBIAcademy'
import StatisticsAcademy from '../../pages/StatisticsAcademy'
import BusinessAcademy from '../../pages/BusinessAcademy'
import Simulations from '../../pages/Simulations'
import DataPlayground from '../../pages/DataPlayground'
import Datasets from '../../pages/Datasets'
import Projects from '../../pages/Projects'
import Portfolio from '../../pages/Portfolio'
import Achievements from '../../pages/Achievements'
import Settings from '../../pages/Settings'
import AdminPanel from '../../pages/AdminPanel'
import OwnerConsole from '../../pages/OwnerConsole'
import type { NavSection } from '../../types'

const PAGES: Record<NavSection, React.ReactNode> = {
  dashboard:    <Dashboard />,
  path:         <Path />,
  search:       <LessonSearch />,
  sql:          <SqlAcademy key="sql" />,
  python:       <PythonAcademy />,
  excel:        <ExcelAcademy />,
  powerbi:      <PowerBIAcademy />,
  statistics:   <StatisticsAcademy />,
  business:     <BusinessAcademy />,
  dataeng:      <SqlAcademy key="dataeng" course="dataeng" />,
  bizsolver:    <SqlAcademy key="bizsolver" course="bizsolver" />,
  foundations:  <SqlAcademy key="foundations" course="foundations" />,
  founder:      <SqlAcademy key="founder" course="founder" />,
  aiml:         <SqlAcademy key="aiml" course="aiml" />,
  techfirst:    <SqlAcademy key="techfirst" course="techfirst" />,
  simulations:  <Simulations />,
  playground:   <DataPlayground />,
  datasets:     <Datasets />,
  projects:     <Projects />,
  portfolio:    <Portfolio />,
  achievements: <Achievements />,
  settings:     <Settings />,
  admin:        <AdminPanel />,
  owner:        <OwnerConsole />,
}

export default function AppShell() {
  const { activeSection, setActiveSection } = useUIStore()

  // Handle navigate events from child components (e.g. InstructorPanel)
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as NavSection
      if (detail) setActiveSection(detail)
    }
    window.addEventListener('navigate', handler)
    return () => window.removeEventListener('navigate', handler)
  }, [setActiveSection])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: 'transparent', overflow: 'hidden' }}>
      <Titlebar />
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        <Sidebar />
        <GlobalInstructor>
          <main style={{ flex: 1, minHeight: 0, minWidth: 0, overflowX: 'hidden', overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
            <ErrorBoundary resetKeys={[activeSection]} onReset={() => setActiveSection('dashboard')}>
              {PAGES[activeSection]}
            </ErrorBoundary>
          </main>
        </GlobalInstructor>
      </div>
      <NotificationStack />
      <Celebration />
    </div>
  )
}
