import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { PwaProvider } from './context/PwaContext';
import { SocketProvider } from './context/SocketContext';
import ProtectedRoute from './components/ProtectedRoute';
import RouteErrorBoundary from './components/RouteErrorBoundary';
import NetworkStatusBanner from './components/NetworkStatusBanner';
import InstallAppBanner from './components/InstallAppBanner';
import UpdatePromptBanner from './components/UpdatePromptBanner';
import MobileBottomNav from './components/MobileBottomNav';
import { useShouldShowBottomNav } from './components/AppAccountSheet';
import { PageSkeleton } from './components/SkeletonLoaders';

const AuthPage = lazy(() => import('./pages/AuthPage'));
const TeacherDashboardPage = lazy(() => import('./pages/TeacherDashboardPage'));
const TeacherClassroomPage = lazy(() => import('./pages/TeacherClassroomPage'));
const TeacherJoinRequestsPage = lazy(() => import('./pages/TeacherJoinRequestsPage'));
const TestEditorPage = lazy(() => import('./pages/TestEditorPage'));
const PdfTestEditorPage = lazy(() => import('./pages/PdfTestEditorPage'));
const TeacherTestResultsPage = lazy(() => import('./pages/TeacherTestResultsPage'));
const TeacherStudentAnalyticsPage = lazy(() => import('./pages/TeacherStudentAnalyticsPage'));
const TeacherAttemptReviewPage = lazy(() => import('./pages/TeacherAttemptReviewPage'));
const StudentDashboardPage = lazy(() => import('./pages/StudentDashboardPage'));
const JoinClassroomPage = lazy(() => import('./pages/JoinClassroomPage'));
const StudentClassroomPage = lazy(() => import('./pages/StudentClassroomPage'));
const TestInstructionsPage = lazy(() => import('./pages/TestInstructionsPage'));
const TestAttemptPage = lazy(() => import('./pages/TestAttemptPage'));
const StudentResultPage = lazy(() => import('./pages/StudentResultPage'));
const StudentAnswerReviewPage = lazy(() => import('./pages/StudentAnswerReviewPage'));

function RootRedirect() {
  const { user, loading } = useAuth();

  if (loading) {
    return <PageSkeleton />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <Navigate to={user.role === 'teacher' ? '/teacher' : '/student'} replace />;
}

function GuestOnlyRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <PageSkeleton />;
  }

  if (user) {
    return <Navigate to={user.role === 'teacher' ? '/teacher' : '/student'} replace />;
  }

  return children;
}

function AppShell() {
  const hasBottomNav = useShouldShowBottomNav();
  const location = useLocation();

  return (
    <div className={`min-h-dvh flex flex-col bg-light-background ${hasBottomNav ? 'pb-20 md:pb-0' : ''}`}>
      <NetworkStatusBanner />
      <InstallAppBanner />
      <RouteErrorBoundary resetKey={`${location.pathname}${location.search}`}>
        <Suspense fallback={<PageSkeleton />}>
          <Routes>
            <Route
              path="/login"
              element={
                <GuestOnlyRoute>
                  <AuthPage />
                </GuestOnlyRoute>
              }
            />
            <Route
              path="/teacher"
              element={
                <ProtectedRoute allowedRoles={['teacher']}>
                  <TeacherDashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/teacher/classrooms/:classroomId"
              element={
                <ProtectedRoute allowedRoles={['teacher']}>
                  <TeacherClassroomPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/teacher/classrooms/:classroomId/requests"
              element={
                <ProtectedRoute allowedRoles={['teacher']}>
                  <TeacherJoinRequestsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/teacher/classrooms/:classroomId/tests/new"
              element={
                <ProtectedRoute allowedRoles={['teacher']}>
                  <TestEditorPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/teacher/classrooms/:classroomId/tests/new-pdf"
              element={
                <ProtectedRoute allowedRoles={['teacher']}>
                  <PdfTestEditorPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/teacher/tests/:testId/edit"
              element={
                <ProtectedRoute allowedRoles={['teacher']}>
                  <TestEditorPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/teacher/tests/:testId/edit-pdf"
              element={
                <ProtectedRoute allowedRoles={['teacher']}>
                  <PdfTestEditorPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/teacher/tests/:testId/results"
              element={
                <ProtectedRoute allowedRoles={['teacher']}>
                  <TeacherTestResultsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/teacher/classrooms/:classroomId/students/:studentId"
              element={
                <ProtectedRoute allowedRoles={['teacher']}>
                  <TeacherStudentAnalyticsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/teacher/attempts/:attemptId/review"
              element={
                <ProtectedRoute allowedRoles={['teacher']}>
                  <TeacherAttemptReviewPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student"
              element={
                <ProtectedRoute allowedRoles={['student']}>
                  <StudentDashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/join"
              element={
                <ProtectedRoute allowedRoles={['student']}>
                  <JoinClassroomPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/classrooms/:classroomId"
              element={
                <ProtectedRoute allowedRoles={['student']}>
                  <StudentClassroomPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/tests/:testId/instructions"
              element={
                <ProtectedRoute allowedRoles={['student']}>
                  <TestInstructionsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/attempts/:attemptId"
              element={
                <ProtectedRoute allowedRoles={['student']}>
                  <TestAttemptPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/attempts/:attemptId/result"
              element={
                <ProtectedRoute allowedRoles={['student']}>
                  <StudentResultPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/attempts/:attemptId/review"
              element={
                <ProtectedRoute allowedRoles={['student']}>
                  <StudentAnswerReviewPage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<RootRedirect />} />
          </Routes>
        </Suspense>
      </RouteErrorBoundary>
      <UpdatePromptBanner />
      <MobileBottomNav />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <SocketProvider>
            <PwaProvider>
              <AppShell />
            </PwaProvider>
          </SocketProvider>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
