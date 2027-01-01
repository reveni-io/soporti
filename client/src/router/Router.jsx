import { Routes, Route, useLocation, useParams, useSearchParams } from 'react-router-dom'
import Chat from '../pages/Chat/Chat.jsx'
import Landing from '../pages/Landing/Landing.jsx'
import LoginPage from '../pages/LoginPage/LoginPage.jsx'
import AdminPage from '../pages/AdminPage/AdminPage.jsx'
import SharedView from '../pages/SharedView/SharedView.jsx'
import OAuthConsent from '../pages/OAuthConsent/OAuthConsent.jsx'
import Lmstfy from '../pages/Lmstfy/Lmstfy.jsx'
import ArtifactView from '../pages/ArtifactView/ArtifactView.jsx'
import SharedArtifact from '../pages/SharedArtifact/SharedArtifact.jsx'
import Videos from '../pages/Videos/Videos.jsx'
import VideoStudio from '../pages/VideoStudio/VideoStudio.jsx'
import VideoBrief from '../pages/VideoBrief/VideoBrief.jsx'
import Analytics from '../pages/Analytics/Analytics.jsx'
import Wrapped from '../pages/Wrapped/Wrapped.jsx'
import Flows from '../pages/Flows/Flows.jsx'
import AuthGate from '../common/AuthGate/AuthGate.jsx'
import ScreenTransition from '../common/ScreenTransition/ScreenTransition.jsx'
import UpdateToast from '../common/UpdateToast/UpdateToast.jsx'
import ImpersonationBanner from '../common/ImpersonationBanner/ImpersonationBanner.jsx'
import { useServiceWorkerNavigation } from '../hooks/useServiceWorkerNavigation/useServiceWorkerNavigation.js'
import { FLOW_VIEW_ASK, FLOW_VIEW_RUNS, NUMERIC_ID_RE, QUESTION_PARAM, SHARE_ID_RE, UUID_RE } from '../constants.js'
import { ROUTES } from './constants.js'
import { pageKey } from './page-key.js'

function ChatRoute() {
  const [searchParams] = useSearchParams()

  return <Chat initialQuestion={searchParams.get(QUESTION_PARAM) ?? ''} />
}

function ShareRoute() {
  const { shareId } = useParams()
  if (!/^[a-f0-9]+$/.test(shareId)) {
    return <Landing />
  }
  return <SharedView shareId={shareId} />
}

function ArtifactRoute() {
  const { id } = useParams()
  if (!UUID_RE.test(id)) {
    return <Landing />
  }
  return <ArtifactView id={id} />
}

function SharedArtifactRoute() {
  const { shareId } = useParams()
  if (!SHARE_ID_RE.test(shareId)) {
    return <Landing />
  }
  return <SharedArtifact shareId={shareId} />
}

function VideoRoute() {
  const { id } = useParams()
  if (!UUID_RE.test(id)) {
    return <Landing />
  }
  return (
    <AuthGate>
      <VideoStudio key={id} id={id} />
    </AuthGate>
  )
}

function VideoBriefRoute() {
  const { id } = useParams()
  if (!UUID_RE.test(id)) {
    return <Landing />
  }
  return (
    <AuthGate>
      <VideoBrief key={id} videoId={id} />
    </AuthGate>
  )
}

function AnalyticsRoute() {
  const { dashboardId } = useParams()

  return (
    <AuthGate>
      <Analytics dashboardId={UUID_RE.test(dashboardId) ? dashboardId : null} />
    </AuthGate>
  )
}

function parseFlowId(raw) {
  return NUMERIC_ID_RE.test(raw ?? '') ? Number(raw) : null
}

function FlowsRoute({ view }) {
  const { flowId, askId } = useParams()

  return (
    <AuthGate>
      <Flows flowId={parseFlowId(flowId)} askId={parseFlowId(askId)} view={view} />
    </AuthGate>
  )
}

export default function Router() {
  const location = useLocation()

  useServiceWorkerNavigation()

  return (
    <>
      <ScreenTransition key={pageKey(location.pathname)}>
        <Routes>
          <Route path={ROUTES.LOGIN} element={<LoginPage />} />
          <Route element={<ChatRoute />}>
            <Route path={ROUTES.CHAT} />
            <Route path={ROUTES.BOTS} />
            <Route path={ROUTES.BOT} />
            <Route path={ROUTES.BOT_MEMORY} />
            <Route path={ROUTES.BOT_SKILLS} />
            <Route path={ROUTES.BOT_SKILL} />
            <Route path={ROUTES.BOT_ROUTINES} />
            <Route path={ROUTES.BOT_ROUTINE} />
            <Route path={ROUTES.SCHEDULES} />
            <Route path={ROUTES.SCHEDULE_NEW} />
            <Route path={ROUTES.SCHEDULE} />
          </Route>
          <Route path={`${ROUTES.ADMIN}/*`} element={<AdminPage />} />
          <Route path={ROUTES.SHARE} element={<ShareRoute />} />
          <Route path={ROUTES.OAUTH_CONSENT} element={<OAuthConsent />} />
          <Route path={ROUTES.LMSTFY} element={<Lmstfy />} />
          <Route path={ROUTES.ARTIFACT} element={<ArtifactRoute />} />
          <Route path={ROUTES.ARTIFACT_SHARE} element={<SharedArtifactRoute />} />
          <Route
            path={ROUTES.VIDEOS}
            element={
              <AuthGate>
                <Videos />
              </AuthGate>
            }
          />
          <Route
            path={ROUTES.VIDEO_NEW}
            element={
              <AuthGate>
                <VideoBrief />
              </AuthGate>
            }
          />
          <Route path={ROUTES.VIDEO} element={<VideoRoute />} />
          <Route path={ROUTES.VIDEO_BRIEF} element={<VideoBriefRoute />} />
          <Route path={ROUTES.ANALYTICS} element={<AnalyticsRoute />} />
          <Route path={ROUTES.ANALYTICS_DASHBOARD} element={<AnalyticsRoute />} />
          <Route
            path={ROUTES.WRAPPED}
            element={
              <AuthGate>
                <Wrapped />
              </AuthGate>
            }
          />
          <Route path={ROUTES.FLOWS} element={<FlowsRoute />} />
          <Route path={ROUTES.FLOW} element={<FlowsRoute />} />
          <Route path={ROUTES.FLOW_RUNS} element={<FlowsRoute view={FLOW_VIEW_RUNS} />} />
          <Route path={ROUTES.FLOW_ASK} element={<FlowsRoute view={FLOW_VIEW_ASK} />} />
          <Route path="*" element={<Landing />} />
        </Routes>
      </ScreenTransition>
      <UpdateToast />
      <ImpersonationBanner />
    </>
  )
}
