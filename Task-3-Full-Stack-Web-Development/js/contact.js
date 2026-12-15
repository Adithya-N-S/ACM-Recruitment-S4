// ============================================================
// contact.js — Contact page form handling
// ============================================================

import { supabase } from "./supabase.js";

import { logout, watchAuth } from "./auth.js";
import {
  showToast,
  showSpinner,
  hideSpinner
} from "./ui.js";


// ─────────────────────────────────────────────────────────────
// Mobile Menu Toggle
// ─────────────────────────────────────────────────────────────
document
  .getElementById("mobileMenuBtn")
  ?.addEventListener("click", () => {
    document
      .getElementById("mobileMenu")
      ?.classList.toggle("hidden");
  });


// ─────────────────────────────────────────────────────────────
// Auth State & Logout
// ─────────────────────────────────────────────────────────────
document
  .getElementById("logoutBtn")
  ?.addEventListener("click", logout);

document
  .getElementById("mobileLogoutBtn")
  ?.addEventListener("click", logout);

watchAuth(
  () => {
    document.getElementById("guestNav")?.classList.add("hidden");
    document.getElementById("userNav")?.classList.remove("hidden");
    document.getElementById("userNav")?.classList.add("flex");
    document.getElementById("mobileGuestNav")?.classList.add("hidden");
    document.getElementById("mobileUserNav")?.classList.remove("hidden");
  },
  () => {
    document.getElementById("guestNav")?.classList.remove("hidden");
    document.getElementById("userNav")?.classList.add("hidden");
    document.getElementById("userNav")?.classList.remove("flex");
    document.getElementById("mobileGuestNav")?.classList.remove("hidden");
    document.getElementById("mobileUserNav")?.classList.add("hidden");
  }
);


// ─────────────────────────────────────────────────────────────
// Contact Form Submit
// ─────────────────────────────────────────────────────────────
document
  .getElementById("sendMessageBtn")
  ?.addEventListener("click", async () => {

    const name = document
      .getElementById("contactName")
      ?.value.trim();

    const email = document
      .getElementById("contactEmail")
      ?.value.trim();

    const subject = document
      .getElementById("contactSubject")
      ?.value.trim();

    const message = document
      .getElementById("contactMessage")
      ?.value.trim();


    // ── Validation ───────────────────────────
    if (!name || !email || !subject || !message) {
      showToast(
        "Please fill in all fields.",
        "error"
      );
      return;
    }

    // Basic email validation
    const emailRegex =
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailRegex.test(email)) {
      showToast(
        "Please enter a valid email.",
        "error"
      );
      return;
    }

    // Prevent empty spam
    if (message.length < 10) {
      showToast(
        "Message is too short.",
        "error"
      );
      return;
    }


    // ── Save to Supabase ─────────────────────
    showSpinner();

    try {

      const { error } = await supabase.from("contact_messages").insert({ name, email, subject, message });
      if (error) throw error;

      showToast(
        "Message sent successfully! 🎉",
        "success"
      );


      // Reset form
      document
        .getElementById("contactName")
        .value = "";

      document
        .getElementById("contactEmail")
        .value = "";

      document
        .getElementById("contactSubject")
        .value = "";

      document
        .getElementById("contactMessage")
        .value = "";

    } catch (err) {

      console.error(err);

      showToast(
        "Failed to send message. Please try again.",
        "error"
      );

    } finally {

      hideSpinner();

    }
  });
