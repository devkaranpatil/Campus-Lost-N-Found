/**
 * Campus Lost & Found - Backend Integration API Layer
 * 
 * BACKEND DEVELOPERS NOTE:
 * This module abstracts all data fetching, report creation, claim processing,
 * authentication, and AI match calculations.
 * To connect your real REST/GraphQL backend (Express, Django, Spring Boot, FastAPI):
 * 1. Replace internal localStorage mock calls with `fetch()` or `axios` requests.
 * 2. Example: `const res = await fetch('/api/v1/items'); return res.json();`
 */

const API_BASE_URL = '/api/v1'; // Configurable REST API Endpoint

export const apiService = {

  /**
   * Fetch all items with optional filters
   * @param {Object} filters { category, status, query }
   */
  async getItems(filters = {}) {
    // Simulated network delay
    await new Promise(resolve => setTimeout(resolve, 150));

    // BACKEND INTEGRATION:
    // return fetch(`${API_BASE_URL}/items?` + new URLSearchParams(filters)).then(res => res.json());

    return window.appState ? window.appState.items : [];
  },

  /**
   * Fetch item by unique ID
   * @param {String} itemId 
   */
  async getItemById(itemId) {
    // BACKEND INTEGRATION:
    // return fetch(`${API_BASE_URL}/items/${itemId}`).then(res => res.json());

    const items = window.appState ? window.appState.items : [];
    return items.find(item => item.id === itemId) || null;
  },

  /**
   * Submit a new Lost or Found item report
   * @param {Object} reportData 
   */
  async submitReport(reportData) {
    // BACKEND INTEGRATION:
    // return fetch(`${API_BASE_URL}/items`, {
    //   method: 'POST',
    //   headers: { 'Content-Type': 'application/json' },
    //   body: JSON.stringify(reportData)
    // }).then(res => res.json());

    const newItem = {
      id: `LNF-${Math.floor(1000 + Math.random() * 9000)}`,
      ...reportData,
      date: new Date().toISOString().split('T')[0]
    };

    if (window.appState) {
      window.appState.items.unshift(newItem);
    }
    return { success: true, item: newItem };
  },

  /**
   * Submit ownership claim verification
   * @param {Object} claimData 
   */
  async submitClaim(claimData) {
    // BACKEND INTEGRATION:
    // return fetch(`${API_BASE_URL}/claims`, {
    //   method: 'POST',
    //   headers: { 'Content-Type': 'application/json' },
    //   body: JSON.stringify(claimData)
    // }).then(res => res.json());

    return {
      success: true,
      claimId: `CLM-${Date.now()}`,
      status: 'Pending Verification'
    };
  },

  /**
   * Authenticate user session
   * @param {String} email 
   * @param {String} password 
   */
  async login(email, password) {
    // BACKEND INTEGRATION:
    // const res = await fetch(`${API_BASE_URL}/auth/login`, {
    //   method: 'POST',
    //   headers: { 'Content-Type': 'application/json' },
    //   body: JSON.stringify({ email, password })
    // });
    // const user = await res.json();
    // localStorage.setItem('campus_user_session', JSON.stringify(user));
    // return user;

    const mockUser = {
      id: 'USR-901',
      name: 'Alex Mercer',
      email: email,
      department: 'Computer Science',
      trustScore: 98
    };
    localStorage.setItem('campus_user_session', JSON.stringify(mockUser));
    return mockUser;
  },

  /**
   * Log out user session & return landing page URL directive
   */
  async logout() {
    // BACKEND INTEGRATION:
    // await fetch(`${API_BASE_URL}/auth/logout`, { method: 'POST' });
    localStorage.removeItem('campus_user_session');
    return { success: true, redirect: 'landing-page' };
  }
};
