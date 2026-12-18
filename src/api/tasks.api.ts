import { apiClient } from './client';
import { API_ENDPOINTS } from './config';

export type TaskAssignType = 'EMPLOYEE' | 'UNIT';
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH';
export type TaskStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';

export interface AssignedTaskItem {
  id: number;
  comp_code: string;
  assign_type: TaskAssignType;
  target_emp_code?: string | null;
  target_emp_name?: string | null;
  target_unit_code?: string | null;
  target_unit_name?: string | null;
  title: string;
  description?: string | null;
  priority: TaskPriority;
  due_date?: string | null;
  status: TaskStatus;
  assigned_by: string;
  assigned_by_name?: string | null;
  emp_remark?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateAssignedTaskPayload {
  assign_type: TaskAssignType;
  target_emp_code?: string;
  target_emp_name?: string;
  target_unit_code?: string;
  target_unit_name?: string;
  title: string;
  description?: string;
  priority?: TaskPriority;
  due_date?: string;
}

export const tasksApi = {
  listTasks(params?: { status?: string; emp_code?: string; unit_code?: string }) {
    const qs = params
      ? '?' +
        Object.entries(params)
          .filter(([, v]) => Boolean(v))
          .map(([k, v]) => `${k}=${encodeURIComponent(v!)}`)
          .join('&')
      : '';
    return apiClient.get<{ results?: AssignedTaskItem[] } | AssignedTaskItem[]>(
      `${API_ENDPOINTS.ASSIGNED_TASKS}${qs}`
    );
  },

  createTask(payload: CreateAssignedTaskPayload) {
    return apiClient.post<{ status: string; message?: string; data?: AssignedTaskItem }>(
      API_ENDPOINTS.ASSIGNED_TASKS,
      payload
    );
  },

  updateStatus(id: number, status: TaskStatus, emp_remark?: string) {
    return apiClient.post<{ status: string; message?: string; data?: AssignedTaskItem }>(
      `${API_ENDPOINTS.ASSIGNED_TASKS}${id}/update-status/`,
      { status, ...(emp_remark !== undefined ? { emp_remark } : {}) }
    );
  },

  deleteTask(id: number) {
    return apiClient.delete<{ status: string; message?: string }>(
      `${API_ENDPOINTS.ASSIGNED_TASKS}${id}/`
    );
  },
};
