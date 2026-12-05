import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import AuthPage from './pages/AuthPage';
import TeacherDashboardPage from './pages/TeacherDashboardPage';
import TeacherClassroomPage from './pages/TeacherClassroomPage';
import TeacherJoinRequestsPage from './pages/TeacherJoinRequestsPage';
import TestEditorPage from './pages/TestEditorPage';
import TeacherTestResultsPage from './pages/TeacherTestResultsPage';
import TeacherStudentAnalyticsPage from './pages/TeacherStudentAnalyticsPage';
import TeacherAttemptReviewPage from './pages/TeacherAttemptReviewPage';
import StudentDashboardPage from './pages/StudentDashboardPage';
import JoinClassroomPage from './pages/JoinClassroomPage';
import StudentClassroomPage from './pages/StudentClassroomPage';
import TestInstructionsPage from './pages/TestInstructionsPage';
import TestAttemptPage from './pages/TestAttemptPage';
import StudentResultPage from './pages/StudentResultPage';
import StudentAnswerReviewPage from './pages/StudentAnswerReviewPage';

function RootRedirect() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-light-background px-page-margin">
        <span className="font-body text-body-md text-light-on-surface-variant">Loading...</span>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <Navigate to={user.role === 'teacher' ? '/teacher' : '/student'} replace />;
}

function GuestOnlyRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-light-background px-page-margin">
        <span className="font-body text-body-md text-light-on-surface-variant">Loading...</span>
      </div>
    );
  }

  if (user) {
    return <Navigate to={user.role === 'teacher' ? '/teacher' : '/student'} replace />;
  }

  return children;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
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
            path="/teacher/tests/:testId/edit"
            element={
              <ProtectedRoute allowedRoles={['teacher']}>
                <TestEditorPage />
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
      </AuthProvider>
    </BrowserRouter>
  );
}
