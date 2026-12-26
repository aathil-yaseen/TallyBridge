package lk.tallybridge.matching;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class MatchingController {

	private final MatchingService matchingService;

	MatchingController(MatchingService matchingService) {
		this.matchingService = matchingService;
	}

	@GetMapping("/api/matching")
	MatchingReport matching() {
		return matchingService.match();
	}

}
