import { Router } from "express";

export const apiRouter = Router();

apiRouter.post("/auth/login", (req, res) => {
    res.json({ message: "Login endpoint", ip: req.ip });
});

apiRouter.post("/auth/register", (req, res) => {
    res.json({ message: "Register endpoint" });
});

apiRouter.get("/data", (req, res) => {
    res.json({ data: Array.from({ length: 100 }, (_, i) => ({ id: i })) });
});
