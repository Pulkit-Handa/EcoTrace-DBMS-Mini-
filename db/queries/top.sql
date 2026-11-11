SELECT d.name AS department,
       SUM(e.value_kgco2) AS total_emission_kg,
       COUNT(*) AS records
FROM emission_records e
JOIN departments d ON d.dept_id = e.dept_id
WHERE e.recorded_at >= DATE_FORMAT(CURRENT_DATE, '%Y-01-01')
  AND (? IS NULL OR d.dept_id = ?)
GROUP BY d.dept_id, d.name
HAVING SUM(e.value_kgco2) >= ?
ORDER BY total_emission_kg DESC
LIMIT 6;
