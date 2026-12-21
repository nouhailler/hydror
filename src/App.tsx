import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AppStateProvider, useAppState } from './state/AppState';
import { ObsStateProvider } from './state/ObsState';
import { MobileNav, Sidebar, Toasts, TopBar } from './components/shell/Shell';
import { CommandPalette } from './components/shell/CommandPalette';
import { StationDrawer } from './components/StationDrawer';
import { ReportBuilder } from './components/reports/ReportBuilder';
import { DemImportDialog } from './components/DemImportDialog';
import { BusyOverlay } from './components/BusyOverlay';
import { ReportViewer } from './components/reports/ReportViewer';
import { MapView } from './views/MapView';
import { HypsometryView } from './views/HypsometryView';
import { LandCoverView } from './views/LandCoverView';
import { FloodView } from './views/FloodView';
import { ReportsView } from './views/ReportsView';
import { ModelView } from './views/ModelView';
import { ModelStateProvider } from './state/ModelState';
import { ScreenType } from './types';

const VIEWS: Record<ScreenType, React.ComponentType> = {
  map: MapView,
  hypsometry: HypsometryView,
  landcover: LandCoverView,
  flood: FloodView,
  model: ModelView,
  reports: ReportsView,
};

function Layout() {
  const { screen } = useAppState();
  const View = VIEWS[screen];
  return (
    <div className="app-backdrop min-h-dvh text-ink-100">
      <div className="no-print">
      <Sidebar />
      <div className="lg:pl-[84px] min-h-dvh flex flex-col">
        <TopBar />
        <main className="flex-1 flex flex-col min-h-0">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={screen}
              className="flex-1 flex flex-col min-h-0"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
            >
              <View />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      <MobileNav />
      <StationDrawer />
      <CommandPalette />
      <ReportBuilder />
      <DemImportDialog />
      <BusyOverlay />
      </div>
      <ReportViewer />
      <div className="no-print">
        <Toasts />
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AppStateProvider>
      <ObsStateProvider>
        <ModelStateProvider>
          <Layout />
        </ModelStateProvider>
      </ObsStateProvider>
    </AppStateProvider>
  );
}
