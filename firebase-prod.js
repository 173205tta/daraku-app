import { initializeApp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js";

import { getAuth } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

import { getFirestore } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

import { firebaseConfig } from "./firebase-config-prod.js";

export const firebaseApp = initializeApp(
  firebaseConfig,
  "daraku-production-initial"
);

export const auth = getAuth(firebaseApp);

export const db = getFirestore(firebaseApp);