import { useNavigate } from "react-router-dom";

const css = `
.gt-nf { min-height: calc(100vh - 69px); background: #f8fafc; display: flex; align-items: center; justify-content: center; padding: 40px var(--page-gutter); }
.gt-nf-card { max-width: 460px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 10px; }
.gt-nf-code { margin: 0; font-size: 64px; font-weight: 800; letter-spacing: -0.03em; color: #16a34a; line-height: 1; }
.gt-nf-card h1 { margin: 0; font-size: 24px; font-weight: 800; }
.gt-nf-card p { margin: 0; font-size: 15px; line-height: 1.6; color: var(--text-muted); }
.gt-nf-actions { display: flex; gap: 10px; flex-wrap: wrap; justify-content: center; margin-top: 14px; }
`;

const NotFound = () => {
    const navigate = useNavigate();
    return (
        <div className="gt-nf">
            <style>{css}</style>
            <div className="gt-nf-card">
                <p className="gt-nf-code">404</p>
                <h1>Page not found</h1>
                <p>The page you're looking for doesn't exist or has moved.</p>
                <div className="gt-nf-actions">
                    <button className="gt-btn gt-btn-primary" onClick={() => navigate("/donate")}>Browse campaigns</button>
                    <button className="gt-btn gt-btn-secondary" onClick={() => navigate("/")}>Go home</button>
                </div>
            </div>
        </div>
    );
};

export default NotFound;