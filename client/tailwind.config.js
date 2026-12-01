/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      // Same tokens HostPanel uses, so ported shell/dashboard components keep
      // their exact font and border language instead of falling back to the
      // Tailwind defaults.
      fontFamily: {
        pregular: ["Poppins-Regular", "sans-serif"],
        pmedium: ["Poppins-SemiBold", "serif"],
        pbold: ["Poppins-Bold", "serif"],
      },
      colors: {
        primary: "#1E3D73",
        accent: "#2563EB",
        "primary-blue": "#2563EB",
      },
      borderWidth: {
        default: "2px",
      },
    },
  },
  plugins: [],
}
