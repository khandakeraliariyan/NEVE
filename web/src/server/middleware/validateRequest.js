import { ZodError } from "zod";

import { firstZodProblem, zodProblem } from "../http/validationProblems.js";

export const validateRequest = (schema) => {
    return (req, res, next) => {
        try {
            const validated = schema.parse({
                body: req.body,
                params: req.params,
                query: req.query,
            });

            req.validated = validated;
            next();
        } catch (error) {
            if (error instanceof ZodError) {
                return res.status(400).json({
                    success: false,
                    message: firstZodProblem(error),
                    errors: error.issues.map((issue) => ({
                        path: issue.path.join("."),
                        message: zodProblem(issue),
                    })),
                });
            }

            next(error);
        }
    };
};
