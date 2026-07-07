/* Shared site behavior */
document.addEventListener("DOMContentLoaded", function () {
  // Mobile nav toggle
  var toggle = document.querySelector(".nav-toggle");
  var links = document.querySelector(".nav-links");
  if (toggle && links) {
    toggle.addEventListener("click", function () {
      var open = links.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    });
  }

  // Footer year
  var yr = document.getElementById("year");
  if (yr) yr.textContent = new Date().getFullYear();

  // Photo upload preview (keyboard accessible)
  var uploadBox = document.getElementById("upload-box");
  var uploadInput = document.getElementById("photo-upload");
  var uploadList = document.getElementById("upload-list");
  if (uploadBox && uploadInput && uploadList) {
    var openPicker = function () { uploadInput.click(); };
    uploadBox.addEventListener("click", openPicker);
    uploadBox.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
        e.preventDefault();
        openPicker();
      }
    });
    uploadBox.addEventListener("dragover", function (e) {
      e.preventDefault();
      uploadBox.classList.add("dragover");
    });
    uploadBox.addEventListener("dragleave", function () {
      uploadBox.classList.remove("dragover");
    });
    uploadBox.addEventListener("drop", function (e) {
      e.preventDefault();
      uploadBox.classList.remove("dragover");
      uploadInput.files = e.dataTransfer.files;
      listFiles();
    });
    uploadInput.addEventListener("change", listFiles);
  }
  function listFiles() {
    uploadList.innerHTML = "";
    Array.prototype.forEach.call(uploadInput.files, function (f) {
      var li = document.createElement("li");
      li.textContent = f.name + " (" + Math.round(f.size / 1024) + " KB)";
      uploadList.appendChild(li);
    });
  }

  // Estimate / contact form.
  // Set data-endpoint on the <form> to a form service URL (e.g. Formspree:
  // https://formspree.io/f/YOUR_ID) to receive real submissions.
  // Without data-endpoint it runs in demo mode (success message only).
  var estimateForm = document.getElementById("estimate-form");
  if (estimateForm) {
    estimateForm.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!estimateForm.checkValidity()) {
        estimateForm.reportValidity();
        return;
      }
      var endpoint = estimateForm.getAttribute("data-endpoint");
      var okBox = document.getElementById("form-success");
      var failBox = document.getElementById("form-error");
      var btn = estimateForm.querySelector("button[type=submit]");

      function showSuccess() {
        estimateForm.style.display = "none";
        if (failBox) failBox.style.display = "none";
        if (okBox) {
          okBox.style.display = "block";
          okBox.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }
      function showFailure() {
        if (failBox) {
          failBox.style.display = "block";
          failBox.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }

      if (endpoint) {
        if (btn) { btn.disabled = true; btn.textContent = "Sending…"; }
        fetch(endpoint, {
          method: "POST",
          body: new FormData(estimateForm),
          headers: { Accept: "application/json" }
        })
          .then(function (r) { r.ok ? showSuccess() : showFailure(); })
          .catch(showFailure)
          .finally(function () {
            if (btn) { btn.disabled = false; btn.textContent = "Send My Request"; }
          });
      } else {
        showSuccess(); // demo mode — connect a form endpoint before launch
      }
    });
  }
});
