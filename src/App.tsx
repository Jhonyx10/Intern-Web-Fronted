import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "@/components/AppShell";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { AuthProvider, useAuth } from "@/lib/auth";
import { ThemeProvider } from "@/context/ThemeContext";
import { NotificationProvider } from "@/context/NotificationContext";
import { CompaniesMapPage } from "@/pages/coordinator/CompaniesMapPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { LoginPage } from "@/pages/LoginPage";
import { LandingPage } from "@/pages/LandingPage";
import { ForgotPasswordPage } from "@/pages/ForgotPasswordPage";
import { AddCompanyPage } from "@/pages/forms/AddCompanyPage";
import CoursePage from "@/pages/CoursePage";
import { CourseFormPage } from "@/pages/forms/CourseFormPage";
import { CompanyDetailsPage } from "@/pages/details/CompanyDetailsPage";
import AdministratorPage from "./pages/AdministratorPage";
import CoordinatorsPage from "./pages/dean/Coordinators";
import CoordinatorDetailsPage from "./pages/details/CoordinatorDetails";
import StudentsPage from "./pages/dean/Students";
import { StudentDetailsPage } from "./pages/details/StudentDetailsPage";
import SchoolYearSectionPage from "./pages/dean/SchoolYearSectionPage";
import DeanSchoolYearPage from "./pages/dean/DeanSchoolYearPage";
import SectionDetailsPage from "./pages/details/SectionDetails";
import Companies from "./pages/Companies";
import { CoordinatorSectionPage } from "./pages/coordinator/CoordinatorSectionPage";
import { SupervisorInternsPage } from "./pages/supervisor/SupervisorInternsPage";
import { SupervisorAttendancePage } from "./pages/supervisor/SupervisorAttendancePage";
import { SupervisorReportsPage } from "./pages/supervisor/SupervisorReportsPage";
import SupervisorInternDetailsPage from "./pages/supervisor/SupervisorInternDetailsPage";
import { SettingsPage } from "./pages/SettingsPage";
import StudentLiveTracker from "./pages/coordinator/StudentLiveTracker";
import CompanyInfo from "./pages/supervisor/CompanyInfo";
import CourseDetailsPage from "./pages/details/CourseDetails";
import EvaluationPage from "./pages/dean/Evaluation";
import EvaluationSubmissionsPage from "./pages/details/EvaluationSumissionPage";
import CreateEvaluationTemplatePage from "./pages/forms/CreateEvaluationTemplatePage";
import { EditEvaluationTemplatePage } from "./pages/forms/EditEvaluationTemplatePage";
import EvaluationTemplateDetails from "./pages/details/EvaluationTemplateDetails";
import EvaluationInternPage from "./pages/forms/EvaluationInternPage";
import { InternEvaluationsPage } from "./pages/InternEvaluationsPage";
import DocumentPage from "./pages/DocumentPage";
import { useGeofenceAlerts } from "./hooks/useGeofenceAlert";
import AddOrganization from "./pages/dean/AddOrganizaton";
import HistoryPage from "./pages/admin/HistoryPage";
import HistoryDetailsPage from "./pages/details/HistoryDetailsPage";
import SchoolYearDetailsPage from "./pages/details/SchoolYearDetailsPage";
import DepartmentDocumentsPage from "./pages/details/DepartmentDocumentsPage";
import { FaceEnrollmentReviewPage } from "./pages/coordinator/FaceEnrollmentReviewPage";
import {
  AnnualReportsPage,
  AttendanceReportsPage,
  ComplianceReportsPage,
  EvaluationReportsPage,
  CompletionReportsPage,
  PlacementReportsPage,
  AuditReportsPage,
  SummaryReportsPage,
} from "./pages/ReportsPage";

import AttendancePage from "./pages/dean/AttendancePage";
import SiteVisitsPage from "./pages/SiteVisitsPage";

function AppContent() {
  const { user } = useAuth();
  useGeofenceAlerts();

  return (
    <NotificationProvider userId={user?.id}>
      <BrowserRouter basename="/app">
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route element={<ProtectedRoute />}>
            <Route element={<AppShell />}>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/companies/map" element={<CompaniesMapPage />} />
              <Route path="/companies/map/add" element={<AddCompanyPage />} />
              <Route path="/add/organization" element={<AddOrganization />} />
              <Route path="/companies/:id" element={<CompanyDetailsPage />} />
              <Route path="/companies" element={<Companies />} />
              <Route path="/courses" element={<CoursePage />} />
              <Route path="/courses/add" element={<CourseFormPage />} />
              <Route path="/courses/:id" element={<CourseFormPage />} />
              <Route
                path="/course/details/:id"
                element={<CourseDetailsPage />}
              />
              <Route path="/administrator" element={<AdministratorPage />} />
              <Route path="/coordinators" element={<CoordinatorsPage />} />
              <Route path="/coordinators/:id" element={<CoordinatorDetailsPage />} />
              <Route path="/students" element={<StudentsPage />} />
              <Route path="/students/:id" element={<StudentDetailsPage />} />
              <Route path="/evaluation" element={<EvaluationPage />} />
              <Route path="/face-enrollments" element={<FaceEnrollmentReviewPage />} />
              <Route
                path="/evaluation/details/:id"
                element={<EvaluationTemplateDetails />}
              />
              <Route
                path="/evaluation/submissions/:id"
                element={<EvaluationSubmissionsPage />}
              />
              <Route
                path="/evaluation/edit/:id"
                element={<EditEvaluationTemplatePage />}
              />
              <Route
                path="/supervisor/interns/:internId/evaluations/:evaluationId"
                element={<EvaluationInternPage />}
              />
              <Route
                path="/evaluation/create"
                element={<CreateEvaluationTemplatePage />}
              />
              <Route
                path="/school-year-section"
                element={<SchoolYearSectionPage />}
              />
              <Route
                path="/school-year-section/:id"
                element={<SectionDetailsPage />}
              />
              <Route path="/dean/coordinators" element={<CoordinatorsPage />} />
              <Route path="/dean/coordinators/:id" element={<CoordinatorDetailsPage />} />
              <Route path="/dean/students" element={<StudentsPage />} />
              <Route
                path="/dean/students/:id"
                element={<StudentDetailsPage />}
              />
              <Route
                path="/dean/school-year-section"
                element={<DeanSchoolYearPage />}
              />
              <Route
                path="/dean/school-year-section/:id"
                element={<SectionDetailsPage />}
              />
              <Route
                path="/coordinator/my-section"
                element={<CoordinatorSectionPage />}
              />
              <Route
                path="/supervisor/interns"
                element={<SupervisorInternsPage />}
              />
              <Route
                path="/supervisor/interns/:id"
                element={<SupervisorInternDetailsPage />}
              />
              <Route
                path="/student/live/location"
                element={<StudentLiveTracker />}
              />
              <Route
                path="/attendance"
                element={<AttendancePage />}
              />
              <Route
                path="/site-visits"
                element={<SiteVisitsPage />}
              />
              <Route path="/reports" element={<Navigate to="/reports/attendance" replace />} />
              <Route path="/reports/attendance" element={<AttendanceReportsPage />} />
              <Route path="/reports/compliance" element={<ComplianceReportsPage />} />
              <Route path="/reports/evaluations" element={<EvaluationReportsPage />} />
              <Route path="/reports/completion" element={<CompletionReportsPage />} />
              <Route path="/reports/placements" element={<PlacementReportsPage />} />
              <Route path="/reports/annual" element={<AnnualReportsPage />} />
              <Route path="/reports/audit" element={<AuditReportsPage />} />
              <Route path="/reports/summary" element={<SummaryReportsPage />} />
              <Route
                path="/intern-evaluations"
                element={<InternEvaluationsPage />}
              />
              <Route
                path="/supervisor/attendance"
                element={<SupervisorAttendancePage />}
              />
              <Route
                path="/supervisor/reports"
                element={<SupervisorReportsPage />}
              />
              <Route
                path="/supervisor/company-info"
                element={<CompanyInfo />}
              />
              <Route
                path="/documents"
                element={<DocumentPage />}
              />
              <Route
                path="/documents/:id"
                element={<DepartmentDocumentsPage />}
              />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/history/school-years/:id" element={<HistoryDetailsPage />} />
              <Route path="/school-year/:id" element={<SchoolYearDetailsPage />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </NotificationProvider>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ThemeProvider>
        <AppContent />
      </ThemeProvider>
    </AuthProvider>
  );
}