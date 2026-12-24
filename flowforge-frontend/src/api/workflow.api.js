import api from "./axios";

export async function getWorkflows() {

    const { data } = await api.get("/workflows");

    return data.workflows ?? data;
}

export async function getWorkflow(id) {

    const { data } = await api.get(`/workflows/${id}`);

    return data.workflow ?? data;
}

export async function createWorkflow(payload) {

    const { data } = await api.post(
        "/workflows",
        payload
    );

    return data.workflow ?? data;
}

export async function updateWorkflow(id, payload) {

    const { data } = await api.patch(
        `/workflows/${id}`,
        payload
    );

    return data.workflow ?? data;
}

export async function deleteWorkflow(id) {

    await api.delete(`/workflows/${id}`);
}

export async function createWorkflowVersion(id) {

    const { data } = await api.post(
        `/workflows/${id}/versions`
    );

    return data.workflowVersion ?? data;
}

export async function publishWorkflowVersion(id, version) {

    const { data } = await api.post(
        `/workflows/${id}/versions/${version}/publish`
    );

    return data.workflowVersion ?? data;
}

export async function executeWorkflow(id, input = {}) {

    const { data } = await api.post(
        `/workflows/${id}/execute`,
        { input }
    );

    return data;
}


// ==========================================
// FETCH EXECUTION HISTORY
// ==========================================

export async function getExecutions(id, signal) {

    const { data } = await api.get(
        `/workflows/${id}/executions`,
        { signal }
    );

    return data.executions ?? data;
}


// ==========================================
// FETCH INDIVIDUAL EXECUTION
// ==========================================

export async function getExecution(
    workflowId,
    executionId,
    signal
) {

    const { data } = await api.get(
        `/workflows/${workflowId}/executions/${executionId}`,
        { signal }
    );

    return data;
}