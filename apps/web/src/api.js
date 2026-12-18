async function request(path, params, data) {
  const url = new URL('/api/' + path, location.origin);
  for (const [key, value] of Object.entries(params ?? {})) url.searchParams.set(key, value);
  const response = await fetch(url, data === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 402) window.dispatchEvent(new Event('subscription-expired'));
    throw Object.assign(new Error(result.error), { status: response.status });
  }
  return result;
}

export const getStatus = () => request('status');
export const login = (credentials) => request('login', {}, credentials);
export const signup = (data) => request('signup', {}, data);
export const getSession = () => request('companies');
export const remote = {
  mecef: (company, id, data) => request('mecef', { company: company.id, id }, data),
  mecefPdf: (company, id) => '/api/mecef/pdf?' + new URLSearchParams({ company: company.id, id }),
  subscription: () => request('subscription'),
  checkout: (plan, amount) => request('subscription/checkout', {}, { plan, amount }),
  verifyPayment: (id) => request('subscription/reconcile', {}, { id }),
  price: (monthly) => request('admin/pricing', {}, { monthly }),
  integrations: (company, range) => request('integration-options', { company: company.id, ...range }),
  integrate: (company, range, data) => request('integrations', { company: company.id, ...range }, data),
  signOut: () => request('logout', {}, {}),
  load: (page, company, range, offset, filter) => request('view', { page, company: company.id, ...range, offset, filter }),
  createContact: (company, input) => request('contacts', { company: company.id }, input),
  options: (company) => request('options', { company: company.id }),
  detail: (company, id) => request('document', { company: company.id, id }),
  create: async (company, draft) => (await request('drafts', { company: company.id }, draft)).id,
  rehearse: (company, id) => request('rehearse', { company: company.id }, { id }),
  post: (company, id) => request('post', { company: company.id }, { id }),
};
