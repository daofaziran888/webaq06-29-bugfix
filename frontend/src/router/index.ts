import { createRouter, createWebHistory } from 'vue-router'

import Overview from '@/views/Overview.vue'
import ReportDossier from '@/views/ReportDossier.vue'
import DossierIntake from '@/views/DossierIntake.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    { path: '/dossier/intake', name: 'dossier-intake', component: DossierIntake },
    { path: '/dossier', name: 'dossier', component: ReportDossier },
    // 生产简报诊断与维修交接台：与独立内部页 /briefing.html 共用同一组件。
    {
      path: '/briefing',
      name: 'briefing-console',
      component: () => import('@/briefing-console/BriefingConsole.vue'),
    },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router
