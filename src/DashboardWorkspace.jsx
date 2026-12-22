import PanelWorkspace, { WorkspacePanel } from "./PanelWorkspace";
import { DASHBOARD_LAYOUT_KEY, DASHBOARD_MODULES } from "./dashboardLayout";

/** Preserve the Panorama module IDs and migrate legacy 1/3, 1/2 and full-width preferences. */
export default function DashboardWorkspace({ modules,toolbarExtra=null }) {
  return (
    <PanelWorkspace page="panorama" title="Resumen financiero" legacyKey={DASHBOARD_LAYOUT_KEY} toolbarExtra={toolbarExtra}>
      {DASHBOARD_MODULES.map(module => (
        <WorkspacePanel key={module.id} id={module.id} label={module.label} span={{ third:4, half:6, full:12 }[module.width]} minSpan={4} enabled={modules[module.id]!=null}>
          {modules[module.id]}
        </WorkspacePanel>
      ))}
    </PanelWorkspace>
  );
}
