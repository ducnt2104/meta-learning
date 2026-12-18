import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { AuthProvider } from '@/contexts/AuthContext';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { LandingPage } from '@/pages/LandingPage';
import { LoginPage } from '@/pages/LoginPage';
import { RegisterPage } from '@/pages/RegisterPage';
import { JoinExamPage } from '@/pages/JoinExamPage';
import { ExamRoomPage } from '@/pages/ExamRoomPage';
import { LearnPage } from '@/pages/LearnPage';
import { LearningPathPage } from '@/pages/LearningPathPage';
import { StudentDashboardPage } from '@/pages/StudentDashboardPage';
import { TeacherDashboardPage } from '@/pages/TeacherDashboardPage';
import { ExamCreatorPage } from '@/pages/ExamCreatorPage';
import { ExamAnalyticsPage } from '@/pages/ExamAnalyticsPage';
import { AdminDashboardPage } from '@/pages/AdminDashboardPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { LibraryPage } from '@/pages/LibraryPage';

export function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />

              {/* Public / Guest-Friendly Learning, Library & Exam Join */}
              <Route path="/library" element={<LibraryPage />} />
              <Route path="/learn" element={<LearnPage />} />
              <Route path="/learn/:pathId" element={<LearningPathPage />} />
              <Route path="/join" element={<JoinExamPage />} />
              <Route path="/exam/:shareCode" element={<ExamRoomPage />} />

              {/* Authenticated Student / Common Dashboard */}
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <StudentDashboardPage />
                  </ProtectedRoute>
                }
              />

              {/* Teacher & Admin Azota-Plus */}
              <Route
                path="/teacher"
                element={
                  <ProtectedRoute roles={['TEACHER', 'ADMIN']}>
                    <TeacherDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/exams/new"
                element={
                  <ProtectedRoute roles={['TEACHER', 'ADMIN']}>
                    <ExamCreatorPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/exams/:id/edit"
                element={
                  <ProtectedRoute roles={['TEACHER', 'ADMIN']}>
                    <ExamCreatorPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/exams/:id/analytics"
                element={
                  <ProtectedRoute roles={['TEACHER', 'ADMIN']}>
                    <ExamAnalyticsPage />
                  </ProtectedRoute>
                }
              />

              {/* Admin Only */}
              <Route
                path="/admin"
                element={
                  <ProtectedRoute roles={['ADMIN']}>
                    <AdminDashboardPage />
                  </ProtectedRoute>
                }
              />

              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
export default App;
