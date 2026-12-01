import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { apiFetch } from '@/lib/api';
import { readCache, writeCache } from '@/lib/cache';

export const hydrateJobsFromCache = createAsyncThunk('jobs/hydrateFromCache', async (key: string) => {
  return readCache<any[]>(key);
});

export const hydrateJobByIdFromCache = createAsyncThunk('jobs/hydrateByIdFromCache', async (id: string) => {
  return readCache<any>(`jobs:detail:${id}`);
});

export const fetchJobs = createAsyncThunk('jobs/fetchJobs', async () => {
  const data = await apiFetch<{ success: boolean; data: any[] }>('/jobs');
  await writeCache('jobs:all', data.data || []);
  return data.data;
});

export const fetchMyJobs = createAsyncThunk('jobs/fetchMyJobs', async () => {
  const data = await apiFetch<{ success: boolean; data: any[] }>('/jobs?myJobs=true');
  await writeCache('jobs:mine', data.data || []);
  return data.data;
});

export const fetchJobById = createAsyncThunk('jobs/fetchJobById', async (id: string) => {
  const data = await apiFetch<{ success: boolean; data: any }>(`/jobs/${id}`);
  if (data.data) await writeCache(`jobs:detail:${id}`, data.data);
  return data.data;
});

export const createJob = createAsyncThunk(
  'jobs/createJob',
  async (jobData: any, { rejectWithValue }) => {
    try {
      const data = await apiFetch<{ success: boolean; data: any }>('/jobs', {
        method: 'POST',
        body: JSON.stringify(jobData),
      });
      return data.data;
    } catch (error: any) {
      return rejectWithValue(error.message || 'Failed to create job');
    }
  }
);

export const updateJob = createAsyncThunk(
  'jobs/updateJob',
  async ({ id, jobData }: { id: string; jobData: any }, { rejectWithValue }) => {
    try {
      const data = await apiFetch<{ success: boolean; data: any }>(`/jobs/${id}`, {
        method: 'PUT',
        body: JSON.stringify(jobData),
      });
      return data.data;
    } catch (error: any) {
      return rejectWithValue(error.message || 'Failed to update job');
    }
  }
);

export const deleteJob = createAsyncThunk(
  'jobs/deleteJob',
  async (id: string, { rejectWithValue }) => {
    try {
      const data = await apiFetch<{ success: boolean; data: { id: string; message: string } }>(
        `/jobs/${id}`,
        { method: 'DELETE' }
      );
      return { ...data.data, id };
    } catch (error: any) {
      return rejectWithValue(error.message || 'Failed to delete job');
    }
  }
);

interface JobsState {
  items: any[];
  currentJob: any | null;
  status: 'idle' | 'loading' | 'succeeded' | 'failed';
  error: string | null;
}

const initialState: JobsState = {
  items: [],
  currentJob: null,
  status: 'idle',
  error: null,
};

const jobsSlice = createSlice({
  name: 'jobs',
  initialState,
  reducers: {
    clearError: (state) => {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(hydrateJobsFromCache.fulfilled, (state, action) => {
        if (action.payload && state.items.length === 0) {
          state.items = action.payload;
          state.status = 'succeeded';
        }
      })
      .addCase(hydrateJobByIdFromCache.fulfilled, (state, action) => {
        if (action.payload) {
          state.currentJob = action.payload;
          state.status = 'succeeded';
        }
      })
      .addCase(fetchJobs.pending, (state) => {
        if (state.items.length === 0) state.status = 'loading';
      })
      .addCase(fetchJobs.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.items = action.payload || [];
      })
      .addCase(fetchJobs.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.error.message || 'Failed to fetch jobs';
      })
      .addCase(fetchMyJobs.pending, (state) => {
        if (state.items.length === 0) state.status = 'loading';
      })
      .addCase(fetchMyJobs.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.items = action.payload || [];
      })
      .addCase(fetchMyJobs.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.error.message || 'Failed to fetch your jobs';
      })
      .addCase(fetchJobById.pending, (state, action) => {
        const hasMatch =
          state.currentJob && (state.currentJob._id === action.meta.arg || state.currentJob.id === action.meta.arg);
        if (!hasMatch) state.status = 'loading';
      })
      .addCase(fetchJobById.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.currentJob = action.payload;
      })
      .addCase(fetchJobById.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.error.message || 'Failed to fetch job';
      })
      .addCase(createJob.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(createJob.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.items.unshift(action.payload);
      })
      .addCase(createJob.rejected, (state, action) => {
        state.status = 'failed';
        state.error = (action.payload as string) || action.error.message || 'Failed to create job';
      })
      .addCase(updateJob.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(updateJob.fulfilled, (state, action) => {
        state.status = 'succeeded';
        const index = state.items.findIndex((job: any) => job._id === action.payload._id);
        if (index !== -1) {
          state.items[index] = action.payload;
        }
        state.currentJob = action.payload;
      })
      .addCase(updateJob.rejected, (state, action) => {
        state.status = 'failed';
        state.error = (action.payload as string) || action.error.message || 'Failed to update job';
      })
      .addCase(deleteJob.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(deleteJob.fulfilled, (state, action) => {
        state.status = 'succeeded';
        const deletedId = action.payload?.id || action.meta.arg;
        state.items = state.items.filter((job: any) => job._id !== deletedId && job.id !== deletedId);
      })
      .addCase(deleteJob.rejected, (state, action) => {
        state.status = 'failed';
        state.error = (action.payload as string) || action.error.message || 'Failed to delete job';
      });
  },
});

export const { clearError } = jobsSlice.actions;
export default jobsSlice.reducer;
