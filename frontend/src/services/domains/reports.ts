import api from '../http';

export interface ReportSummaryItem {
  label: string;
  value: number | string;
}

export interface ReportData {
  type: string;
  title: string;
  from: string;
  to: string;
  rows: Array<Record<string, unknown>>;
  summary: ReportSummaryItem[];
  truncated: boolean;
}

export const getReportData = async (type: string, from: string, to: string): Promise<ReportData> => {
  const response = await api.get(`/reports/${type}`, { params: { from, to } });
  return response.data;
};

export const downloadReportExcel = async (type: string, from: string, to: string): Promise<void> => {
  const response = await api.get(`/reports/${type}/export.xlsx`, { params: { from, to }, responseType: 'blob' });
  const url = window.URL.createObjectURL(new Blob([response.data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `reporte_${type}_${from}_${to}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
};
