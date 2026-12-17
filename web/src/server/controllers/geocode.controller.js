import { geocodeArea } from "../services/geocode.service.js";

const MAX_LENGTH = 120;

// GET /api/v1/geocode?area=Dhanmondi&city=Dhaka
export const getGeocode = async (req, res, next) => {
    try {
        const area = typeof req.query.area === "string" ? req.query.area.trim() : "";
        const city = typeof req.query.city === "string" ? req.query.city.trim() : "";

        if (!area && !city) {
            return res.status(400).json({ success: false, message: "Enter an area or a city." });
        }
        if (area.length > MAX_LENGTH || city.length > MAX_LENGTH) {
            return res.status(400).json({ success: false, message: "Area and city must be shorter." });
        }

        let result;
        try {
            result = await geocodeArea({ area, city });
        } catch {
            return res.status(502).json({ success: false, message: "Location search is unavailable right now. Place the pin by hand." });
        }

        if (!result) {
            return res.status(404).json({ success: false, message: "Couldn't find that place on the map. Place the pin by hand." });
        }

        return res.status(200).json({
            success: true,
            data: { ...result, attribution: "© OpenStreetMap contributors" },
        });
    } catch (error) {
        next(error);
    }
};
