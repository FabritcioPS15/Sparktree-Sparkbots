import api from '../http';

// ============ Assignment / Agent workload endpoints ============
export const getAssignmentAgents = async () => {
  try {
    const response = await api.get('/assignment/agents');
    return response.data;
  } catch (error) {
    console.error('Error fetching assignment agents:', error);
    throw error;
  }
};

export const setAgentAvailability = async (isAvailable: boolean) => {
  try {
    const response = await api.post('/assignment/availability', { isAvailable });
    return response.data;
  } catch (error) {
    console.error('Error setting agent availability:', error);
    throw error;
  }
};

export const setAgentOnlineStatus = async (isOnline: boolean) => {
  try {
    const response = await api.post('/assignment/online-status', { isOnline });
    return response.data;
  } catch (error) {
    console.error('Error setting agent online status:', error);
    throw error;
  }
};
