SELECT d.name AS department,
       d.emission_cap,
       t.total AS ytd_emissions,
       (t.total - d.emission_cap) AS overage_kg
FROM departments d
JOIN (
     SELECT dept_id, SUM(value_kgco2) AS total
       FROM emission_records
      WHERE recorded_at >= DATE_FORMAT(CURRENT_DATE, '%Y-01-01')
      GROUP BY dept_id
) t ON t.dept_id = d.dept_id
WHERE d.dept_id IN (
     SELECT e.dept_id
       FROM emission_records e
      WHERE e.recorded_at >= DATE_FORMAT(CURRENT_DATE, '%Y-01-01')
      GROUP BY e.dept_id
     HAVING SUM(e.value_kgco2) > (
            SELECT dx.emission_cap
              FROM departments dx
             WHERE dx.dept_id = e.dept_id
     )
)
AND (? IS NULL OR d.dept_id = ?)
ORDER BY overage_kg DESC;
