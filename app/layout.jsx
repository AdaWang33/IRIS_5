export const metadata = { title: "SignChef", description: "Cook with sign language" };
export const viewport = { themeColor: "#f7d154" };
export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, background: "#fff7d6", color: "#111", fontFamily: "system-ui, sans-serif" }}>
        {children}
      </body>
    </html>
  );
}
