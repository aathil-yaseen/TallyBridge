package lk.tallybridge.security;

import java.security.Principal;
import java.util.List;
import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Says who is signed in. A browser asks this first, and also receives its CSRF token here. */
@RestController
class MeController {

	/**
	 * @param username null if nobody is signed in
	 * @param demoPeople the people a visitor of the online demo can sign in as. Empty everywhere else
	 */
	record Me(String username, boolean uploadsAllowed, List<DemoPerson> demoPeople) {
	}

	record DemoPerson(String username, String password) {
	}

	private final boolean uploadsAllowed;
	private final List<DemoPerson> demoPeople;

	MeController(DemoPasswords passwords, @Value("${tallybridge.uploads-allowed:true}") boolean uploadsAllowed,
			@Value("${tallybridge.show-demo-passwords:false}") boolean showDemoPasswords) {
		this.uploadsAllowed = uploadsAllowed;
		this.demoPeople = showDemoPasswords
				? passwords.demoPasswords().entrySet().stream()
						.sorted(Map.Entry.comparingByKey())
						.map(entry -> new DemoPerson(entry.getKey(), entry.getValue()))
						.toList()
				: List.of();
	}

	@GetMapping("/api/me")
	Me me(Principal principal) {
		return new Me(principal == null ? null : principal.getName(), uploadsAllowed, demoPeople);
	}

}
