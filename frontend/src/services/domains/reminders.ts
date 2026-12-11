import api from '../http';

// ========== REMINDERS ==========
export const parseReminderExcel = async (fileName: string, base64Data: string) => {
  try {
    const response = await api.post('/reminders/parse-excel', { fileName, base64Data });
    return response.data;
  } catch (error) {
    console.error('Error parsing reminder Excel:', error);
    throw error;
  }
};

export const downloadDynamicTemplateExcel = async (variables: string[], templateName?: string): Promise<Blob> => {
  const response = await api.post('/reminders/template-excel-dynamic', { variables, templateName }, { responseType: 'blob' });
  return response.data;
};

export const exportReminderExcel = async (id: string, reminderName?: string): Promise<void> => {
  try {
    const response = await api.get(`/reminders/${id}/export-excel`, { responseType: 'blob' });
    const blob = new Blob([response.data], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const cleanName = (reminderName || 'recordatorio').toLowerCase().replace(/[^a-z0-9]/g, '_');
    link.download = `reporte_${cleanName}_${new Date().toISOString().split('T')[0]}.xlsx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  } catch (error) {
    console.error('Error exporting reminder report:', error);
    throw error;
  }
};

export const exportGeneralRemindersExcel = async (): Promise<void> => {
  try {
    const response = await api.get('/reminders/export/general', { responseType: 'blob' });
    const blob = new Blob([response.data], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `reporte_general_recordatorios_${new Date().toISOString().split('T')[0]}.xlsx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  } catch (error) {
    console.error('Error exporting general reminders report:', error);
    throw error;
  }
};

export const getAllReminderContacts = async (id: string) => {
  try {
    const response = await api.get(`/reminders/${id}/contacts-all`);
    return response.data;
  } catch (error) {
    console.error('Error fetching all reminder contacts:', error);
    throw error;
  }
};

export const getReminders = async () => {
  try {
    const response = await api.get('/reminders');
    return response.data;
  } catch (error) {
    console.error('Error fetching reminders:', error);
    throw error;
  }
};

export const getReminder = async (id: string) => {
  try {
    const response = await api.get(`/reminders/${id}`);
    return response.data;
  } catch (error) {
    console.error('Error fetching reminder:', error);
    throw error;
  }
};

export const createReminder = async (data: {
  name: string;
  messageTemplate: string;
  whatsappConnectionId: string | null;
  scheduleType?: string;
  scheduledAt?: string | null;
  recurringCron?: string | null;
  delayMs?: number;
  contacts: Array<{ phone: string; variables: Record<string, string> }>;
  imageBase64?: string | null;
  metaTemplateName?: string;
  metaTemplateLanguage?: string;
}) => {
  try {
    const response = await api.post('/reminders', data);
    return response.data;
  } catch (error) {
    console.error('Error creating reminder:', error);
    throw error;
  }
};

export const updateReminder = async (id: string, data: any) => {
  try {
    const response = await api.put(`/reminders/${id}`, data);
    return response.data;
  } catch (error) {
    console.error('Error updating reminder:', error);
    throw error;
  }
};

export const sendReminder = async (id: string) => {
  try {
    const response = await api.post(`/reminders/${id}/send`);
    return response.data;
  } catch (error) {
    console.error('Error sending reminder:', error);
    throw error;
  }
};

export const pauseReminder = async (id: string) => {
  try {
    const response = await api.post(`/reminders/${id}/pause`);
    return response.data;
  } catch (error) {
    console.error('Error pausing reminder:', error);
    throw error;
  }
};

export const resumeReminder = async (id: string) => {
  try {
    const response = await api.post(`/reminders/${id}/resume`);
    return response.data;
  } catch (error) {
    console.error('Error resuming reminder:', error);
    throw error;
  }
};

export const cancelReminder = async (id: string) => {
  try {
    const response = await api.post(`/reminders/${id}/cancel`);
    return response.data;
  } catch (error) {
    console.error('Error cancelling reminder:', error);
    throw error;
  }
};

export const deleteReminder = async (id: string) => {
  try {
    const response = await api.delete(`/reminders/${id}`);
    return response.data;
  } catch (error) {
    console.error('Error deleting reminder:', error);
    throw error;
  }
};
